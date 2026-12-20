import os,sys,subprocess,tempfile,time,socket
from pathlib import Path
import httpx
# Harmless verification of the process-level execution filter.
r=subprocess.run([sys.executable,'-c',"import app,os;app.lockdown();\ntry: os.execv('/bin/true',['true'])\nexcept PermissionError: print('exec blocked');raise SystemExit(42)"],env=dict(os.environ,ORIGIN='http://127.0.0.1:8123'))
assert r.returncode==42
with tempfile.TemporaryDirectory() as t:
    data,state=Path(t)/'data',Path(t)/'state';data.mkdir();state.mkdir()
    (state/'initial').write_text('test password only')
    (data/'link').symlink_to(state)
    (data/'photo.png').write_bytes(b'\x89PNG\r\n\x1a\n'+b'test')
    with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
    origin=f'http://127.0.0.1:{port}'
    proc=subprocess.Popen([sys.executable,'-m','uvicorn','app:app','--no-access-log','--port',str(port),'--no-proxy-headers'],env=dict(os.environ,DATA=str(data),STATE=str(state),ORIGIN=origin))
    try:
        for i in range(80):
            try:
                if httpx.get(origin,trust_env=False).status_code==200:break
            except httpx.HTTPError:time.sleep(.1)
        client=httpx.Client(base_url=origin,headers={'origin':origin,'x-matrix':'1'},trust_env=False)
        def post(action,**kw):return client.post('/api/'+action,json=kw)
        assert post('list',path='').status_code==401
        assert post('login',name='admin',password='test password only').is_success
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
        assert post('user',name='guest',role='read',password='test password only').is_success
        assert post('login',name='guest',password='test password only').is_success
        assert post('change',op='mkdir',name='no',path='').status_code==403
        assert post('admin').status_code==403
        assert post('note',body='no',id=2).status_code==403
        assert post('note').json()['body']=='shared'
        print('All API checks passed')
    finally:proc.terminate();proc.wait(timeout=8)
