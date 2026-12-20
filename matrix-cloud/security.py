"""Fail-closed kernel execution restrictions for the trusted server process."""
import ctypes,errno,os

def landlock_execute(libc,lib):
    # An empty execute-only Landlock ruleset denies every future execution.
    # Older kernels / Docker profiles may not permit Landlock; seccomp remains mandatory.
    create=lib.seccomp_syscall_resolve_name(b'landlock_create_ruleset')
    restrict=lib.seccomp_syscall_resolve_name(b'landlock_restrict_self')
    if min(create,restrict)<0:return False
    rights=ctypes.c_uint64(1) # LANDLOCK_ACCESS_FS_EXECUTE
    fd=libc.syscall(ctypes.c_long(create),ctypes.byref(rights),ctypes.c_size_t(ctypes.sizeof(rights)),0)
    if fd<0:return False
    try:return libc.syscall(ctypes.c_long(restrict),ctypes.c_int(fd),0)==0
    finally:os.close(fd)

def lockdown():
    libc=ctypes.CDLL(None,use_errno=True)
    libc.syscall.restype=ctypes.c_long
    if libc.prctl(38,ctypes.c_ulong(1),0,0,0)!=0 or libc.prctl(39,0,0,0,0)!=1:
        raise RuntimeError('PR_SET_NO_NEW_PRIVS failed')
    lib=ctypes.CDLL('libseccomp.so.2')
    landlock=landlock_execute(libc,lib)
    lib.seccomp_init.restype=ctypes.c_void_p
    ctx=ctypes.c_void_p(lib.seccomp_init(ctypes.c_uint32(0x7fff0000)))
    def check(v):
        if v!=0:raise RuntimeError('seccomp failed')
    if not ctx:raise RuntimeError('seccomp failed')
    try:
        check(lib.seccomp_attr_set(ctx,4,1)) # synchronize all server threads
        for call in (b'execve',b'execveat'):
            nr=lib.seccomp_syscall_resolve_name(call)
            if nr<0:raise RuntimeError('missing syscall')
            check(lib.seccomp_rule_add(ctx,0x50000|errno.EPERM,nr,0))
        check(lib.seccomp_load(ctx))
    finally:lib.seccomp_release(ctx)
    if libc.prctl(21,0,0,0,0)!=2:raise RuntimeError('seccomp not active')
    # Attempt harmless, fixed binaries, never uploaded content. If either call
    # unexpectedly succeeds, it replaces the process and startup cannot continue.
    try:os.execv('/bin/true',['true'])
    except PermissionError as e:
        if e.errno!=errno.EPERM:raise RuntimeError('execve not blocked by seccomp') from e
    argv=(ctypes.c_char_p*2)(b'true',None)
    env=(ctypes.c_char_p*1)(None)
    nr=lib.seccomp_syscall_resolve_name(b'execveat')
    ret=libc.syscall(ctypes.c_long(nr),ctypes.c_int(-100),ctypes.c_char_p(b'/bin/true'),argv,env,ctypes.c_int(0))
    if ret!=-1 or ctypes.get_errno()!=errno.EPERM:raise RuntimeError('execveat not blocked by seccomp')
    return {'seccomp':True,'no_new_privs':True,'landlock':landlock}
