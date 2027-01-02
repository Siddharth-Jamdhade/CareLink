"""CareLink single-band demo: an ordinary NFC link plus one encrypted fictional visit."""
import re
import os
import hashlib
import time
import webbrowser
from urllib.parse import urlsplit, parse_qsl
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
import json
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ORIGIN = 'https://carelink-hospital-portal-sj.jamdhadesiddharth69.chatgpt.site'
UID_PATTERN = re.compile(r'[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}')
START = 448
TOTAL = 888
BLANK_NDEF = b'\x03\x00\xfe\x00' + bytes(884)


def patient_code(url):
    if not url.isascii() or not url.isprintable() or '#' in url:
        raise ValueError("Use the original CareLink HTTPS wristband link.")
    parts = urlsplit(url)
    if (parts.scheme != 'https' or parts.netloc != urlsplit(ORIGIN).netloc
            or parts.path not in ('','/') or parts.fragment):
        raise ValueError("Only the configured CareLink portal is allowed.")
    query = parse_qsl(parts.query,keep_blank_values=True,strict_parsing=True)
    params = dict(query)
    if (len(params)!=len(query) or set(params)-{'patient','view','source'}
            or params.get('view')!='portal' or params.get('source','nfc')!='nfc'
            or not UID_PATTERN.fullmatch(params.get('patient',''))):
        raise ValueError("Use Wristband link from the fictional patient's overview.")
    return params['patient']


def portal_link(code):
    return ORIGIN+'/?patient='+code+'&view=portal&source=nfc'


def ndef(url):
    patient_code(url)
    raw = url.encode('ascii')
    if len(raw)>240:
        raise ValueError("The demo URL must be 240 bytes or shorter.")
    msg = bytes([3,len(raw)+5,0xd1,1,len(raw)+1,0x55,0])+raw+b'\xfe'
    return msg.ljust(START,b'\0')


def read_link(image):
    if len(image)!=TOTAL or image[0]!=3 or not 6<=image[1]<=245:
        raise ValueError("Expected a short URL from the CareLink wristband writer.")
    url = image[7:image[1]+2].decode('ascii')
    if image[:START]!=ndef(url):
        raise ValueError("Unexpected tag format or other data in link area. No changes.")
    return patient_code(url)


def aad(uid, link, header):
    if len(uid)!=7:
        raise ValueError("Expected NTAG216.")
    return b'CareLink-Dual-v1'+uid+link+header


def decode_dual(image,key,uid):
    code=read_link(image)
    packet=image[START:]
    n=int.from_bytes(packet[2:4],'big')
    if not any(packet):
        raise ValueError("URL only. Use setup to add a fictional summary.")
    if packet[:2]!=b'RX' or not 29<=n<=436 or any(packet[4+n:]):
        raise ValueError("Incomplete or unknown content. Preserve the band and check the original.")
    data=AESGCM(key).decrypt(packet[4:16],packet[16:4+n],aad(uid,image[:START],packet[:4]))
    return code,json.loads(data)


def legacy_context(uid,image,header):
    return b'CareLink-Linked-v1'+uid+hashlib.sha256(image[:START]).digest()+header


def legacy_pair(port,key,uid,image,code,io):
    """Use the second vacant slot of an existing single-visit offline demo."""
    records=io.decode(image,key,uid)
    if len(records)!=1:
        raise ValueError("Pairing needs one saved visit and one free slot. Nothing was erased.")
    io.show(records)
    print("This uses the second slot for an encrypted link. USB reader only. Portal ID ending:",code[-8:])
    if input("Confirm the same fictional patient. Type LINK to continue: ").strip()!='LINK':
        print("Cancelled.")
        return
    header=b'RX'+(36+28).to_bytes(2,'big')
    nonce=os.urandom(12)
    cipher=AESGCM(key).encrypt(nonce,code.encode('ascii'),legacy_context(uid,image,header))
    payload=(header+nonce+cipher).ljust(440,b'\0')
    write_summary(port,key,uid,image[:START],payload,(code,records[0]),io)


def unpack_band(image,key,uid,io):
    if image[:8]!=io.PREFIX:
        return decode_dual(image,key,uid)
    packet=image[START:]
    if packet[:4]!=b'RX\x00\x40':
        raise ValueError("No paired link.")
    if any(packet[68:]):
        raise ValueError("Unexpected data in protected link slot.")
    code=AESGCM(key).decrypt(packet[4:16],packet[16:68],legacy_context(uid,image,packet[:4])).decode('ascii')
    patient_code(portal_link(code))
    return code,io.decode(image[:START]+bytes(440),key,uid)[0]


def setup_band(port,key,rx,url,io):
    code=patient_code(url)
    link=ndef(portal_link(code))
    uid,image=io.scan(port)
    if not rx and image[:8]==io.PREFIX and any(image[8:START]):
        return legacy_pair(port,key,uid,image,code,io)
    if not rx:
        raise ValueError("Use setup --file demo.json for a blank or URL-only band.")
    data=io.pack(rx)
    fresh=image in (bytes(TOTAL),BLANK_NDEF)
    if not fresh:
        if image[:8]==io.PREFIX:
            raise ValueError("Offline-only band. Use the original read command. No visits overwritten.")
        if read_link(image)!=code:
            raise ValueError("Existing patient link differs. No write performed.")
        if any(image[START:]):
            raise ValueError("The summary area is occupied. Nothing was replaced.")
        link=image[:START]
    print("Band UID:",uid.hex().upper(),"| Demo patient:",rx["patient"],"| Portal ID ending:",code[-8:])
    if input("Check that the fictional patient and portal link belong together. Type LINK to save: ").strip()!='LINK':
        print("Cancelled.")
        return
    if fresh:
        if io.ask(port,"WRITE U"+link[:440].hex().upper(),12)!='WRITTEN':
            raise ValueError("URL write unconfirmed.")
        next_uid,image=io.scan(port,5)
        if next_uid!=uid or image!=link+bytes(440):
            raise ValueError("URL verification failed. Keep the same band still.")
    header=b'RX'+(len(data)+28).to_bytes(2,'big')
    nonce=os.urandom(12)
    cipher=AESGCM(key).encrypt(nonce,data,aad(uid,link,header))
    payload=(header+nonce+cipher).ljust(440,b'\0')
    write_summary(port,key,uid,link,payload,(code,rx),io)


def write_summary(port,key,uid,link,payload,expected,io):
    if io.ask(port,'WRITE 1'+payload.hex().upper(),12)!='WRITTEN':
        raise ValueError("Summary write unconfirmed. Check the band.")
    check_uid,check=io.scan(port,5)
    if check_uid!=uid or check!=link+payload or unpack_band(check,key,uid,io)!=expected:
        raise ValueError("Verification failed. Check the original.")
    print("SUCCESS: confirmed both the portal link and encrypted summary. Remove the band.")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args):
        return None


def portal_available():
    # Probe only the configured site without the patient's identifier or browser cookies.
    request=Request(ORIGIN+'/',method='HEAD',headers={'Cache-Control':'no-store'})
    try:
        with build_opener(NoRedirect()).open(request,timeout=3) as result:
            return 200<=result.status<300
    except HTTPError as exc:
        with exc:
            return exc.code in (401,403) or (exc.code in (301,302,303,307,308)
                    and bool(exc.headers.get('Location')))
    except (OSError,ValueError):
        return False


def present(uid,image,key,io,mode):
    if not any(image) or (image[:8]==io.PREFIX and image[START:START+4]!=b'RX\x00\x40'):
        records=io.decode(image,key,uid)
        if records:
            print("Offline-only band. No portal link.")
            io.show(records)
        else:
            print("Blank band. Use setup first.")
        return
    code,rx=unpack_band(image,key,uid,io)
    io.validate(rx)
    if mode!='read' and portal_available():
        if webbrowser.open(portal_link(code),new=2):
            print("Portal reachable. Opening the patient page. Hospital sign-in may be required.")
            return
        print("Browser launch failed.")
    elif mode!='read':
        print("Portal unavailable. Showing the summary from this band.")
    io.show([rx])


def run(port,key,io,mode):
    print("Tap one wristband. Keep it still until the reader responds.")
    if mode!='watch':
        present(*io.scan(port),key,io,mode)
        return
    print("Remove the band between scans. Press Ctrl+C to stop.")
    last=None
    absent=0
    while True:
        reply=io.ask(port,'READ')
        if reply=='NO_TAG':
            absent+=1
            if absent>=3:
                last=None
        else:
            uid,image=io.parse_scan(reply)
            absent=0
            if uid!=last:
                last=uid
                try:
                    present(uid,image,key,io,mode)
                except io.InvalidTag:
                    print("Authentication failed. Check the band and key.")
                except ValueError as exc:
                    print("Scan refused:",exc)
        time.sleep(.25)
