"""Push either the resource catalog (including art assets) or the Android build to an installed Yejian server."""
import argparse
import hashlib
import json
from pathlib import Path
import shlex
import struct
import subprocess
import time

p = argparse.ArgumentParser()
p.add_argument('channel', choices=['android', 'resources'])
p.add_argument('host', help='SSH 主机别名或 user@host')
p.add_argument('--key', type=Path)
args = p.parse_args()
if args.host.startswith('-'):
    p.error('invalid host')
folder = Path(__file__).resolve().parents[1] / 'dist' / 'releases'
name = args.channel + '.json'
index = (folder / name).read_bytes()
meta = json.loads(index)
app = args.channel == 'android'
field = 'code' if app else 'version'
version = meta[field]
if type(version) is not int or version <= 0:
    raise ValueError('Invalid version')
datafile = f'yejian-{version}.apk' if app else f'library-{version}.json'
payload = (folder / datafile).read_bytes()
sha = hashlib.sha256(payload).hexdigest()
if meta['sha256'] != sha:
    raise ValueError('资源文件的校验值不匹配')

# 打包附加的 art/* 资产（仅 resources 通道）：[count:u32] ([name_len:u16][name][sha64][size:u32][bytes])*
art_blob = bytearray()
asset_count = 0
if not app:
    pack = json.loads(payload)
    assets = pack.get('assets') or []
    asset_count = len(assets)
    art_blob.extend(struct.pack('>I', asset_count))
    for item in assets:
        fname = item['file']
        fsha = item['sha256']
        fdata = (folder / 'art' / fname).read_bytes()
        if hashlib.sha256(fdata).hexdigest() != fsha:
            raise ValueError(f'素材文件校验值不匹配: {fname}')
        nb = fname.encode('utf-8')
        art_blob.extend(struct.pack('>H', len(nb)))
        art_blob.extend(nb)
        art_blob.extend(fsha.encode('ascii'))
        art_blob.extend(struct.pack('>I', len(fdata)))
        art_blob.extend(fdata)
else:
    art_blob.extend(struct.pack('>I', 0))

# 完整资产与主文件先落地，版本清单最后原子替换。使用同一个 SSH 会话。
program = """
import os,hashlib,json,re,struct,sys,tempfile,fcntl
from pathlib import Path
base=Path('/var/www/yejian/releases')
base.mkdir(mode=0o755,parents=True,exist_ok=True)
artdir=base/'art'
artdir.mkdir(mode=0o755,parents=True,exist_ok=True)
name,field,datafile,sha,size=sys.argv[1:]
lock=open(base/'.publish.lock','a')
fcntl.flock(lock,fcntl.LOCK_EX)
def read_exact(n):
    buf=bytearray()
    while len(buf)<n:
        chunk=sys.stdin.buffer.read(n-len(buf))
        if not chunk: raise ValueError('Unexpected EOF')
        buf.extend(chunk)
    return bytes(buf)
(count,)=struct.unpack('>I',read_exact(4))
for _ in range(count):
    (nlen,)=struct.unpack('>H',read_exact(2))
    fname=read_exact(nlen).decode('utf-8')
    if not re.fullmatch(r'[a-z0-9_-]{3,80}\\.(svg|webp|png)',fname): raise ValueError('Bad asset name')
    fsha=read_exact(64).decode('ascii')
    (flen,)=struct.unpack('>I',read_exact(4))
    fdata=read_exact(flen)
    if hashlib.sha256(fdata).hexdigest()!=fsha: raise ValueError('Asset transfer failed: '+fname)
    dest=artdir/fname
    if not dest.exists() or hashlib.sha256(dest.read_bytes()).hexdigest()!=fsha:
        with tempfile.NamedTemporaryFile(dir=artdir,delete=False) as f:
            f.write(fdata)
        os.chmod(f.name,0o644)
        os.replace(f.name,dest)
data=read_exact(int(size))
raw=sys.stdin.buffer.read(8192)
meta=json.loads(raw)
if hashlib.sha256(data).hexdigest()!=sha or meta['sha256']!=sha:raise ValueError('Transfer failed')
target=base/name
if target.exists():
    old=json.loads(target.read_bytes())
    if old[field]>meta[field] or old[field]==meta[field] and old['sha256']!=sha:
        raise ValueError('请递增版本号后发布')
for dest,content in [(base/datafile,data),(target,raw)]:
    with tempfile.NamedTemporaryFile(dir=base,delete=False) as f:
        f.write(content)
    os.chmod(f.name,0o644)
    os.replace(f.name,dest)
print(datafile,sha,'assets:',count)
"""
command = ['ssh','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=12']
if args.key:
    command.extend(['-i',str(args.key),'-o','IdentitiesOnly=yes'])
remote=shlex.join(['python3','-c',program,name,field,datafile,sha,str(len(payload))])
stream_input = bytes(art_blob) + payload + index
for attempt in range(1, 5):
    result = subprocess.run(command+[args.host,remote],input=stream_input,timeout=180)
    if result.returncode == 0:
        break
    if result.returncode != 255 or attempt == 4:
        raise subprocess.CalledProcessError(result.returncode, result.args)
    time.sleep(2)
