import os, stat, contextlib, ctypes, errno, secrets, sqlite3, hashlib, json, time, re, shutil
from urllib.parse import quote
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import FileResponse, StreamingResponse, JSONResponse
from starlette.background import BackgroundTask

ROOT=os.environ.get('DATA','/srv')
STATE=os.environ.get('STATE','/state')
ORIGIN=os.environ['ORIGIN']
assert ORIGIN.startswith(('https://','http://127.0.0.1:'))
HOST=ORIGIN.split('//',1)[1]
PREFIX='.matrix-part-'
libc=ctypes.CDLL(None,use_errno=True)
sessions={}
failures={}

def require(ok,msg='Ongeldige aanvraag',code=400):
    if not ok: raise HTTPException(code,msg)

def valid(n):
    return isinstance(n,str) and 0<len(n.encode())<=255 and n not in ('.','..') and not n.startswith(PREFIX) and '/' not in n and '\\' not in n and n.isprintable()

@contextlib.contextmanager
def directory(path):
    require(isinstance(path,str) and len(path)<4096)
    flags=os.O_DIRECTORY|os.O_NOFOLLOW|os.O_RDONLY
    fd=os.open(ROOT,flags)
    try:
        dev=os.fstat(fd).st_dev
        for part in path.split('/') if path else []:
            require(valid(part))
            nxt=os.open(part,flags,dir_fd=fd)
            os.close(fd);fd=nxt
            require(os.fstat(fd).st_dev==dev,'Andere schijf geblokkeerd',403)
        yield fd
    finally: os.close(fd)

def info(fd,name):
    require(valid(name))
    s=os.stat(name,dir_fd=fd,follow_symlinks=False)
    require(s.st_dev==os.fstat(fd).st_dev and (stat.S_ISDIR(s.st_mode) or (stat.S_ISREG(s.st_mode) and s.st_nlink==1)),'Geen gewoon bestand of map',403)
    return dict(name=name,folder=stat.S_ISDIR(s.st_mode),size=s.st_size,modified=s.st_mtime,version=f'{s.st_ino}-{s.st_mtime_ns}-{s.st_size}')

def listing(path):
    with directory(path) as fd:
        out=[]
        for n in os.listdir(fd):
            try: out.append(info(fd,n))
            except (OSError,HTTPException,UnicodeError): pass
        return sorted(out,key=lambda a:(not a['folder'],a['name'].casefold()))

def reader(fd,n):
    require(not info(fd,n)['folder'])
    f=os.open(n,os.O_NOFOLLOW|os.O_RDONLY|os.O_NONBLOCK,dir_fd=fd)
    s=os.fstat(f)
    if not stat.S_ISREG(s.st_mode) or s.st_nlink!=1 or s.st_dev!=os.fstat(fd).st_dev:
        os.close(f);raise HTTPException(403,'Bestand geblokkeerd')
    return os.fdopen(f,'rb')

def move(fd,n,target,new):
    require(valid(new))
    if libc.renameat2(fd,n.encode(),target,new.encode(),1)!=0:
        e=ctypes.get_errno();raise OSError(e,os.strerror(e))

@contextlib.contextmanager
def output(fd,n):
    require(valid(n))
    tmp=PREFIX+secrets.token_hex(16)
    f=os.open(tmp,os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW|os.O_WRONLY,0o600,dir_fd=fd)
    try:
        with os.fdopen(f,'wb') as stream:
            yield stream
            stream.flush();os.fsync(stream.fileno())
        move(fd,tmp,fd,n)
    finally:
        with contextlib.suppress(FileNotFoundError):os.unlink(tmp,dir_fd=fd)

def change(d):
    op,n=d['op'],d['name']
    require(valid(n))
    with directory(d['path']) as fd:
        if op=='mkdir':os.mkdir(n,0o700,dir_fd=fd);return
        if op=='new':
            with output(fd,n):pass
            return
        f=info(fd,n)
        require(f['version']==d['version'],'Bestand gewijzigd. Vernieuw eerst.',409)
        if op=='delete':(os.rmdir if f['folder'] else os.unlink)(n,dir_fd=fd);return
        require(op in ('move','copy'))
        with directory(d['target']) as dst:
            if op=='move':move(fd,n,dst,d['new'])
            else:
                with reader(fd,n) as src, output(dst,d['new']) as out:shutil.copyfileobj(src,out,1048576)

def lockdown():
    lib=ctypes.CDLL('libseccomp.so.2')
    lib.seccomp_init.restype=ctypes.c_void_p
    ctx=ctypes.c_void_p(lib.seccomp_init(ctypes.c_uint32(0x7fff0000)))
    def check(v):
        if v!=0:raise RuntimeError('seccomp failed')
    if not ctx:raise RuntimeError('seccomp failed')
    try:
        check(lib.seccomp_attr_set(ctx,4,1))
        for call in (b'execve',b'execveat'):
            nr=lib.seccomp_syscall_resolve_name(call)
            if nr<0:raise RuntimeError('missing syscall')
            check(lib.seccomp_rule_add(ctx,0x50000|errno.EPERM,nr,0))
        check(lib.seccomp_load(ctx))
    finally:lib.seccomp_release(ctx)

def digest(p,s):
    require(isinstance(p,str) and len(p)<=256)
    return hashlib.scrypt(p.encode(),salt=s,n=2**17,r=8,p=1,maxmem=200000000)
def user(n,p,r):
    require(isinstance(n,str) and re.fullmatch(r'[a-z0-9._-]{1,40}',n) and r in ('admin','edit','read'))
    require(isinstance(p,str) and 12<=len(p)<=256,'Minimaal 12 tekens')
    salt=secrets.token_bytes(16)
    db.execute('INSERT OR REPLACE INTO users VALUES (?,?,?,?)',(n,salt,digest(p,salt),r))

@contextlib.asynccontextmanager
async def startup(app):
    global db
    os.umask(0o077)
    assert os.getuid()!=0,'Run as non-root'
    a,b=os.path.realpath(ROOT),os.path.realpath(STATE)
    assert os.path.commonpath([a,b]) not in (a,b),'Separate data and state'
    if os.environ.get('REQUIRE_NOEXEC')=='1':
        flags=os.statvfs(ROOT).f_flag
        required=os.ST_NOEXEC | os.ST_NOSUID | os.ST_NODEV
        if flags & required != required:raise RuntimeError('Data mount must have noexec,nosuid,nodev')
    lockdown()
    db=sqlite3.connect(STATE+'/matrix.db',isolation_level=None)
    db.executescript("""
    CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY,salt BLOB,pw BLOB,role TEXT);
    CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY AUTOINCREMENT,body TEXT,author TEXT,stamp INTEGER);
    INSERT INTO notes(body,author,stamp) SELECT '', 'Matrix',unixepoch() WHERE NOT EXISTS(SELECT 1 FROM notes);
    CREATE TABLE IF NOT EXISTS prefs(id INTEGER PRIMARY KEY,value TEXT);
    INSERT OR IGNORE INTO prefs VALUES(1,'{"thumbs":true,"preload":true,"grid":false,"note":true,"limit":512,"cache":32}');
    """)
    if not db.execute('SELECT 1 FROM users').fetchone():
        with open(STATE+'/initial') as f:user('admin',f.read().strip(),'admin')
    if os.path.exists(STATE+'/initial'):os.unlink(STATE+'/initial')
    with directory(''):pass
    yield
    db.close()
app=FastAPI(lifespan=startup,docs_url=None,redoc_url=None,openapi_url=None)

@app.middleware('http')
async def guard(req,call):
    if req.headers.get('host')!=HOST or (req.method!='GET' and (req.headers.get('origin')!=ORIGIN or req.headers.get('x-matrix')!='1')):
        return JSONResponse({'detail':'Ongeldige herkomst'},403)
    try:r=await call(req)
    except (OSError,ValueError,TypeError,KeyError,AttributeError,sqlite3.Error,UnicodeError) as e:
        r=JSONResponse({'detail':'Naam bestaat al' if isinstance(e,FileExistsError) else 'Controleer naam, rechten en vrije ruimte. Alleen lege mappen kunnen weg.'},400)
    r.headers.update({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"})
    return r
@app.get('/')
async def home():return FileResponse('static/index.html')
@app.get('/static/{name}')
async def static(name:str):
    require(name in ('app.js','style.css'));return FileResponse('static/'+name)
def identity(req,write=False,admin=False):
    key=req.cookies.get('matrix')
    n,r,expiry=sessions.get(key,('','',0))
    require(expiry>time.time(),'Log opnieuw in',401)
    require(not write or r!='read','Alleen lezen',403)
    require(not admin or r=='admin','Geen beheerrechten',403)
    return n,r
def prefs():return json.loads(db.execute('SELECT value FROM prefs').fetchone()[0])
def note():
    i,b,a,s=db.execute('SELECT * FROM notes ORDER BY id DESC LIMIT 1').fetchone()
    return dict(id=i,body=b,author=a,stamp=s)

@app.post('/api/{action}')
async def api(action:str,req:Request):
    raw=bytearray()
    async for chunk in req.stream():
        raw.extend(chunk);require(len(raw)<=512000,'Te veel tekst')
    d=json.loads(raw);require(type(d)==dict)
    if action=='login':
        now=time.time();ip=req.client.host
        attempts=failures[ip]=[t for t in failures.get(ip,[]) if t>now-60]
        require(len(attempts)<8,'Wacht een minuut',429);attempts.append(now)
        n=d['name'];row=db.execute('SELECT salt,pw,role FROM users WHERE name=?',(n,)).fetchone()
        s,p,r=row or (bytes(16),b'','')
        require(secrets.compare_digest(digest(d['password'],s),p),'Naam of wachtwoord onjuist',401)
        failures.pop(ip,None)
        for k in list(sessions):
            if sessions[k][2]<=now:sessions.pop(k)
        token=secrets.token_urlsafe(32);sessions[token]=(n,r,now+43200)
        res=JSONResponse(True);res.set_cookie('matrix',token,httponly=True,secure=ORIGIN.startswith('https'),samesite='strict',max_age=43200)
        return res
    n,r=identity(req)
    if action=='logout':
        sessions.pop(req.cookies.get('matrix'),None);res=JSONResponse(True);res.delete_cookie('matrix');return res
    if action=='me':return dict(name=n,role=r,prefs=prefs())
    if action=='list':return listing(d['path'])
    if action=='change':identity(req,write=True);change(d);return True
    if action=='note':
        cur=note()
        if 'body' in d:
            identity(req,write=True);require(type(d['body'])==str and len(d['body'])<=64000,'Maximaal 64.000 tekens')
            require(cur['id']==d['id'],'Nieuwere versie beschikbaar',409)
            db.execute('INSERT INTO notes(body,author,stamp) VALUES(?,?,unixepoch())',(d['body'],n))
            db.execute('DELETE FROM notes WHERE id <= (SELECT max(id)-10 FROM notes)')
            return note()
        return cur if cur['id']!=d.get('id') else None
    if action=='history':return db.execute('SELECT * FROM notes ORDER BY id DESC').fetchall()
    identity(req,admin=True)
    if action=='admin':
        disk=shutil.disk_usage(ROOT)
        return dict(users=db.execute('SELECT name,role FROM users ORDER BY name').fetchall(),free=disk.free,total=disk.total,locked=True,noexec=bool(os.statvfs(ROOT).f_flag & os.ST_NOEXEC),prefs=prefs())
    if action=='user':
        target=d['name'];require(target!=n or (d['role']=='admin' and d.get('password')),'Eigen beheerder behouden')
        if d['role']=='remove':db.execute('DELETE FROM users WHERE name=?',(target,))
        elif d.get('password'):user(target,d['password'],d['role'])
        else:
            require(d['role'] in ('read','edit','admin'));require(db.execute('UPDATE users SET role=? WHERE name=?',(d['role'],target)).rowcount,'Vul een wachtwoord in')
        for k in list(sessions):
            if sessions[k][0]==target:sessions.pop(k)
        return True
    if action=='prefs':
        require(set(d)==set(prefs()) and all(type(d[k])==bool for k in ('thumbs','preload','grid','note')))
        require(type(d['limit'])==int and 1<=d['limit']<=10240 and type(d['cache'])==int and 0<=d['cache']<=256)
        db.execute('UPDATE prefs SET value=?',(json.dumps(d),));return True
    raise HTTPException(404)

@app.post('/upload')
async def upload(req:Request,path:str,name:str):
    identity(req,write=True);limit=prefs()['limit']*1048576;size=0
    with directory(path) as fd,output(fd,name) as dst:
        async for part in req.stream():
            size+=len(part);require(size<=limit,'Boven uploadlimiet',413)
            require(shutil.disk_usage(ROOT).free>len(part)+67108864,'Onvoldoende vrije ruimte',507)
            dst.write(part)
        identity(req,write=True)
    return True
@app.get('/file')
async def download(req:Request,path:str,name:str,photo:bool=False):
    identity(req)
    with directory(path) as fd:f=reader(fd,name)
    mime='application/octet-stream'
    if photo:
        sig=f.read(16);f.seek(0)
        if sig.startswith(b'\xff\xd8\xff'):mime='image/jpeg'
        elif sig.startswith(b'\x89PNG\r\n\x1a\n'):mime='image/png'
        elif sig.startswith(b'RIFF') and sig[8:12]==b'WEBP':mime='image/webp'
        elif sig.startswith((b'GIF87a',b'GIF89a')):mime='image/gif'
        else:f.close();raise HTTPException(415,'Geen ondersteunde foto')
    def chunks():
        with f:
            while data:=f.read(262144):yield data
    return StreamingResponse(chunks(),media_type=mime,background=BackgroundTask(f.close),headers={'Content-Disposition':('inline' if photo else 'attachment')+"; filename*=UTF-8''"+quote(name,safe='')})
