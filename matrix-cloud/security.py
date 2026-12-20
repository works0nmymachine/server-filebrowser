"""Fail-closed kernel execution restrictions for the trusted server process."""
import ctypes,errno

def lockdown():
    # Snap Docker cannot always set this before the first exec. Set it in
    # the trusted app process, before any incoming request, and verify it.
    libc=ctypes.CDLL(None,use_errno=True)
    if libc.prctl(38,ctypes.c_ulong(1),0,0,0)!=0 or libc.prctl(39,0,0,0,0)!=1:
        raise RuntimeError('PR_SET_NO_NEW_PRIVS failed')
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

