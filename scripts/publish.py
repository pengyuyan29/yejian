"""Push either the resource catalog or the Android build to an installed Yejian server."""
import argparse
import hashlib
import json
from pathlib import Path
import shlex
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
# 完整文件先落地，版本清单最后原子替换。使用同一个 SSH 会话。
program = """
import os,hashlib,json,sys,tempfile,fcntl
from pathlib import Path
base=Path('/var/www/yejian/releases')
base.mkdir(mode=0o755,parents=True,exist_ok=True)
name,field,datafile,sha,size=sys.argv[1:]
lock=open(base/'.publish.lock','a')
fcntl.flock(lock,fcntl.LOCK_EX)
data=sys.stdin.buffer.read(int(size))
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
print(datafile,sha)
"""
command = ['ssh','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=12']
if args.key:
    command.extend(['-i',str(args.key),'-o','IdentitiesOnly=yes'])
remote=shlex.join(['python3','-c',program,name,field,datafile,sha,str(len(payload))])
for attempt in range(1, 5):
    result = subprocess.run(command+[args.host,remote],input=payload+index,timeout=120)
    if result.returncode == 0:
        break
    if result.returncode != 255 or attempt == 4:
        raise subprocess.CalledProcessError(result.returncode, result.args)
    time.sleep(2)
