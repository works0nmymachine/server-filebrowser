import os,sys,subprocess,tempfile,time,socket
from pathlib import Path
import httpx
# Harmless verification of the process-level execution filter.
r=subprocess.run([sys.executable,'-c',"import app,os,ctypes;app.lockdown();assert ctypes.CDLL(None).prctl(39,0,0,0,0)==1;\ntry: os.execv('/bin/true',['true'])\nexcept PermissionError: print('exec blocked');raise SystemExit(42)"],env=dict(os.environ,ORIGIN='http://127.0.0.1:8123',LAN_CIDR='127.0.0.0/8'))
assert r.returncode==42
r=subprocess.run([sys.executable,'-c',"import app;from types import SimpleNamespace as N; assert app.allowed_client(N(client=N(host='192.168.50.25'))); assert not app.allowed_client(N(client=N(host='192.168.51.25'))); assert not app.allowed_client(N(client=N(host='8.8.8.8'))); print('LAN scope passed')"],env=dict(os.environ,ORIGIN='http://192.168.50.24:3923',LAN_CIDR='192.168.50.0/24'))
assert r.returncode==0
with tempfile.TemporaryDirectory() as t:
    data,state=Path(t)/'data',Path(t)/'state';data.mkdir();state.mkdir()
    (data/'link').symlink_to(state)
    (data/'photo.png').write_bytes(b'\x89PNG\r\n\x1a\n'+b'test')
    with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
    origin=f'http://127.0.0.1:{port}'
    proc=subprocess.Popen([sys.executable,'-m','uvicorn','app:app','--no-access-log','--port',str(port),'--no-proxy-headers'],env=dict(os.environ,DATA=str(data),STATE=str(state),ORIGIN=origin,LAN_CIDR='127.0.0.0/8'))
    try:
        for i in range(80):
            try:
                if httpx.get(origin,trust_env=False).status_code==200:break
            except httpx.HTTPError:time.sleep(.1)
        client=httpx.Client(base_url=origin,headers={'origin':origin,'x-matrix':'1'},trust_env=False)
        def post(action,**kw):return client.post('/api/'+action,json=kw)
        for name,media in [('logo.svg','image/svg+xml'),('icon-192.png','image/png'),('icon-512.png','image/png'),('manifest.webmanifest','application/manifest+json'),('terminal-mono.woff','font/woff')]:
            asset=client.get('/static/'+name)
            assert asset.is_success and asset.headers['content-type'].startswith(media)
        assert client.get('/static/app.py').status_code==400
        assert "manifest-src 'self'" in client.get('/').headers['content-security-policy']
        assert "font-src 'self'" in client.get('/').headers['content-security-policy']
        assert post('list',path='').is_success
        assert post('me').json()['open']
        assert post('login').status_code==404
        assert post('admin').json()['locked']
        assert post('list',path='..').status_code==400
        assert post('list',path='link').status_code==400
        assert client.get('/file?path=&name=link').status_code==403
        assert client.post('/api/change',headers={'origin':'https://example.org'}).status_code==403
        assert client.post('/upload?path=&name=test.exe',content=b'test').is_success
        assert client.post('/upload?path=&name=test.exe',content=b'test').status_code==400
        assert (data/'test.exe').stat().st_mode&0o777==0o600
        assert client.get('/file?path=&name=test.exe&photo=true').status_code==415
        assert 'attachment' in client.get('/file?path=&name=test.exe').headers['content-disposition']
        assert client.get('/file?path=&name=photo.png&photo=true').headers['content-type']=='image/png'
        assert post('change',op='mkdir',name='docs',path='').is_success
        version=next(f['version'] for f in post('list',path='').json() if f['name']=='test.exe')
        assert post('change',op='move',name='test.exe',version=version,path='',target='docs',new='file.txt').is_success
        assert post('note',body='shared',id=1).is_success
        assert post('note',body='stale',id=1).status_code==409
        assert post('user').status_code==404
        assert post('note').json()['body']=='shared'
        print('All API checks passed')
    finally:proc.terminate();proc.wait(timeout=8)
