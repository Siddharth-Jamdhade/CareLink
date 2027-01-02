import contextlib
import io
import json
import os
import unittest
from pathlib import Path
import band
import dual
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
A = json.loads((HERE / 'demo.json').read_text())
B = json.loads((HERE / 'demo2.json').read_text())
UID = bytes.fromhex('04123456789001')
KEY = os.urandom(32)


class USB:
    """Synthetic serial device with an in-memory 888-byte band."""
    def __init__(self, memory=band.EMPTY):
        self.memory = memory

    def write(self, command):
        cmd = command.decode().strip()
        if cmd == 'READ':
            self.reply = 'TAG '+UID.hex().upper()+' '+self.memory.hex().upper()
        else:
            assert cmd.startswith('WRITE ') and len(cmd)==887
            offset=0 if cmd[6]=='U' else 8+int(cmd[6])*440
            data=bytes.fromhex(cmd[7:])
            prefix=band.PREFIX if cmd[6]=='0' else self.memory[:offset]
            self.memory=prefix+data+self.memory[offset+440:]
            self.reply='WRITTEN'

    def read_until(self, sep, limit):
        return (self.reply+'\r\n').encode()


URL=dual.portal_link('12345678-0000-4000-8000-123456789abc')

class DualTest(unittest.TestCase):
    def enroll(self,image=band.EMPTY,rx=A):
        usb=USB(image)
        with contextlib.redirect_stdout(io.StringIO()),patch('builtins.input',return_value='LINK'):
            dual.setup_band(usb,KEY,rx,URL,band)
        return usb.memory

    def test_blank_and_url_only(self):
        for prior in [band.EMPTY,dual.BLANK_NDEF,dual.ndef(URL)+bytes(440)]:
            image=self.enroll(prior)
            self.assertEqual(image[:448],dual.ndef(URL))
            self.assertNotIn(b'Fictional',image)
            self.assertEqual(dual.unpack_band(image,KEY,UID,band),(dual.patient_code(URL),A))
            with self.assertRaises(ValueError):
                self.enroll(image)

    def test_auto_modes(self):
        image=self.enroll()
        for available,launched,mode in [(True,True,'auto'),(True,False,'auto'),(False,False,'auto'),(True,True,'read')]:
            with patch.object(dual,'portal_available',return_value=available) as probe, patch.object(dual.webbrowser,'open',return_value=launched) as browser,contextlib.redirect_stdout(io.StringIO()) as out:
                dual.run(USB(image),KEY,band,mode)
                self.assertEqual(probe.call_count,int(mode!='read'))
                if mode!='read' and available:
                    browser.assert_called_once_with(URL,new=2)
                else:
                    browser.assert_not_called()
                self.assertEqual('Fictional item A' in out.getvalue(),mode=='read' or not (available and launched))

    def test_existing_offline_summary(self):
        original=band.PREFIX+band.seal(A,KEY,UID,0)+bytes(440)
        image=self.enroll(original,None)
        self.assertEqual(image[:448],original[:448])
        self.assertEqual(dual.unpack_band(image,KEY,UID,band),(dual.patient_code(URL),A))
        with self.assertRaises(ValueError):
            self.enroll(original[:448]+band.seal(B,KEY,UID,1),None)
        with self.assertRaises(band.InvalidTag):
            dual.unpack_band(image,bytes(32),UID,band)

    def test_wrong_link_wrong_key_and_tampering(self):
        for bad in [URL.replace('https:','http:'),URL.replace('https://','https://example.org/'),URL+'&patient=bad',URL+'&next=https://example.org']:
            with self.assertRaises(ValueError):
                dual.patient_code(bad)
        with self.assertRaises(ValueError):
            self.enroll(dual.ndef(URL.replace('12345678','92345678'))+bytes(440))
        image=self.enroll()
        with patch.object(dual.webbrowser,'open') as browser,patch.object(dual,'portal_available') as probe:
            for raw,key,uid in [(image,bytes(32),UID),(image,KEY,bytes(7)),(image.replace(b'12345678',b'92345678'),KEY,UID),(image[:491]+bytes(397),KEY,UID)]:
                with self.assertRaises((band.InvalidTag,ValueError)):
                    dual.present(uid,raw,key,band,'auto')
            browser.assert_not_called()
            probe.assert_not_called()

    def test_continuous_reader(self):
        image=self.enroll()
        tag='TAG '+UID.hex().upper()+' '+image.hex().upper()
        with patch.object(band,'ask',side_effect=[tag,tag,'NO_TAG','NO_TAG','NO_TAG',tag,KeyboardInterrupt()]),patch.object(dual.time,'sleep'),patch.object(dual,'present') as present,contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaises(KeyboardInterrupt):
                dual.run(None,KEY,band,'watch')
            self.assertEqual(present.call_count,2)

class OfflineTest(unittest.TestCase):
    def test_fresh_laptop(self):
        first=USB()
        with contextlib.redirect_stdout(io.StringIO()):
            band.operate(first,KEY,A)
        self.assertNotIn(b'Fictional', first.memory)
        second=USB(first.memory)
        with contextlib.redirect_stdout(io.StringIO()) as out:
            band.operate(second,KEY)
            band.operate(second,KEY,B)
        self.assertIn('Fictional item A',out.getvalue())
        self.assertEqual(band.decode(second.memory,KEY,UID),[A,B])
        self.assertEqual(first.memory[:448],second.memory[:448])
        with self.assertRaisesRegex(ValueError,'full'):
            band.prepare(second.memory,KEY,UID,{**A,'visit':'DEMO-V003'})

    def test_integrity(self):
        raw=band.PREFIX+band.seal(A,KEY,UID,0)+bytes(440)
        for key,uid in [(os.urandom(32),UID),(KEY,bytes(7))]:
            with self.assertRaises(band.InvalidTag):
                band.decode(raw,key,uid)
        for pos in (0,8,11,13,26,161,447,450):
            changed=bytearray(raw)
            changed[pos]^=1
            with self.assertRaises((ValueError,band.InvalidTag)):
                band.decode(bytes(changed),KEY,UID)

    def test_write_guards(self):
        raw=band.PREFIX+band.seal(A,KEY,UID,0)+bytes(440)
        for rx in [A,{**B,'patient':'DEMO-OTHER'}]:
            with self.assertRaises(ValueError):
                band.prepare(raw,KEY,UID,rx)
        with self.assertRaises(ValueError):
            band.prepare(b'\x03\x06\xd1\x01'+bytes(884),KEY,UID,A)
        with self.assertRaises(ValueError):
            band.pack({**A,'medicines':A['medicines']*10})
        with self.assertRaises(ValueError):
            band.decode(raw[:-1],KEY,UID)

    def test_capacity(self):
        rx=json.loads(json.dumps(A))
        rx['medicines'][0]['name']+='x'*(408-len(band.pack(rx)))
        raw=band.EMPTY
        for i in range(2):
            rx['visit']='DEMO-V00'+str(i+1)
            _,packet=band.prepare(raw,KEY,UID,rx)
            self.assertEqual(len(packet),440)
            raw=band.PREFIX+raw[8:8+i*440]+packet+bytes((1-i)*440)
            self.assertEqual(len(raw),888)
            self.assertEqual(band.decode(raw,KEY,UID)[i],rx)


if __name__=='__main__':
    unittest.main()
