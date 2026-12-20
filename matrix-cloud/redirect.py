"""Local, data-free HTTP entry point. Never serves or receives files."""
import os, ipaddress
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from security import lockdown

ip=os.environ['LAN_IP']
lan=ipaddress.IPv4Network(os.environ['LAN_CIDR'])
assert ipaddress.IPv4Address(ip) in lan
assert any(lan.subnet_of(ipaddress.IPv4Network(n)) for n in ('192.168.0.0/16','172.16.0.0/12','10.0.0.0/8'))
port=int(os.environ.get('LEGACY_PORT','3923'))
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if ipaddress.IPv4Address(self.client_address[0]) not in lan or self.headers.get('Host')!=f'{ip}:{port}':
            self.send_error(403)
            return
        self.send_response(302)
        self.send_header('Location',f'https://{ip}:8443/')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length','0')
        self.end_headers()
    do_HEAD=do_GET
    def log_message(self,*args):pass
class Server(ThreadingHTTPServer):
    def get_request(self):
        conn,address=super().get_request()
        conn.settimeout(5)
        return conn,address
assert os.getuid()!=0, "Run as non-root"
lockdown()
Server((ip,port),Handler).serve_forever()
