"""CareLink offline wristband experiment. Fictional records only."""
import argparse
from datetime import date
import json
import os
from pathlib import Path
import re
import sys
import time

import serial
from serial.tools import list_ports
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.exceptions import InvalidTag
import dual

SIZE, SLOT = 888, 440
EMPTY = bytes(SIZE)
PREFIX = b"\x03\x00\xfe\x00" + bytes(4)
LIMIT = SLOT - 4 - 12 - 16
DEFAULT_KEY = Path.home() / "CareLinkDemo" / "band.key"
HERE = Path(sys.executable if getattr(sys, "frozen", False) else __file__).resolve().parent


def validate(rx):
    if not isinstance(rx, dict) or set(rx) != {"patient", "visit", "date", "facility", "medicines"}:
        raise ValueError("Use all five fields from demo.json. Extra or missing fields are refused.")
    for field in ("patient", "visit", "facility"):
        if not isinstance(rx[field], str) or not re.fullmatch(r"DEMO-[A-Z0-9-]{1,40}", rx[field]):
            raise ValueError(f"{field} needs a fictional DEMO- code.")
    if not isinstance(rx["date"], str) or date.fromisoformat(rx["date"]).isoformat() != rx["date"]:
        raise ValueError("Use YYYY-MM-DD.")
    if not isinstance(rx["medicines"], list) or not rx["medicines"]:
        raise ValueError("Enter at least one fictional medicine.")
    for med in rx["medicines"]:
        if not isinstance(med, dict) or set(med) != {"name", "strength", "dose", "route", "frequency", "duration"}:
            raise ValueError("Each medicine must contain the six fields in demo.json.")
        for value in med.values():
            if not isinstance(value, str) or not value.strip() or not value.isprintable():
                raise ValueError("Each medicine field must be non-empty printable text.")
    return rx


def pack(rx):
    data = json.dumps(validate(rx), ensure_ascii=False, separators=(",", ":")).encode()
    if len(data) > LIMIT:
        raise ValueError(f"Summary takes {len(data)} bytes. Maximum {LIMIT}. No fields were truncated.")
    return data


def context(uid, slot, header):
    if len(uid) != 7 or slot not in (0, 1):
        raise ValueError("Unexpected UID or slot.")
    return b"CareLink-Rx-v1" + uid + bytes([slot]) + header


def seal(rx, key, uid, slot):
    data = pack(rx)
    header = b"RX" + (len(data) + 28).to_bytes(2, "big")
    nonce = os.urandom(12)
    body = nonce + AESGCM(key).encrypt(nonce, data, context(uid, slot, header))
    return (header + body).ljust(SLOT, b"\0")


def decode(image, key, uid):
    if len(image) != SIZE:
        raise ValueError("Incomplete scan.")
    if image == EMPTY:
        return []
    if image[:8] != PREFIX:
        raise ValueError("Existing URL, other format or incomplete data. Use a fresh blank NTAG216.")
    records = []
    for i in (0, 1):
        slot = image[8+i*SLOT:8+(i+1)*SLOT]
        if not any(slot):
            continue
        n = int.from_bytes(slot[2:4], "big")
        if i != len(records) or slot[:2] != b"RX" or not 29 <= n <= SLOT-4 or any(slot[4+n:]):
            raise ValueError("Unrecognized or interrupted write. Preserve the band and check the original.")
        data = AESGCM(key).decrypt(slot[4:16], slot[16:4+n], context(uid, i, slot[:4]))
        rx = validate(json.loads(data))
        if records and (rx["patient"] != records[0]["patient"] or rx["visit"] == records[0]["visit"]):
            raise ValueError("Inconsistent records on band.")
        records.append(rx)
    return records


def prepare(image, key, uid, rx):
    records = decode(image, key, uid)
    if records and rx["patient"] != records[0]["patient"]:
        raise ValueError("Patient code differs. Use another band.")
    if any(r["visit"] == rx["visit"] for r in records):
        raise ValueError("Visit already recorded. No update required.")
    if len(records) == 2:
        raise ValueError("Both demo slots are full. No overwriting. Use another blank band.")
    packet = seal(rx, key, uid, len(records))
    return records, packet


def ask(port, cmd, seconds=4):
    port.write((cmd + "\n").encode("ascii"))
    end = time.monotonic()+seconds
    buf = bytearray()
    while time.monotonic() < end:
        chunk = port.read_until(b"\n", 1900)
        buf.extend(chunk)
        if len(buf)>1900:
            raise ValueError("Unexpected serial data. Check the firmware.")
        if buf.endswith(b"\n"):
            result = buf.decode("ascii").strip()
            if result.startswith("ERR "):
                raise ValueError(result[4:])
            return result
    raise ValueError("USB timeout. Check firmware, port and USB CDC. After a write, run read to check.")


def scan(port, wait=30):
    deadline = time.monotonic()+wait
    while time.monotonic()<deadline:
        result = ask(port, "READ")
        if result == "NO_TAG":
            time.sleep(0.18)
            continue
        return parse_scan(result)
    raise ValueError("No band detected. Place one NTAG216 flat on the antenna.")


def parse_scan(result):
    match = re.fullmatch(r"TAG ([0-9A-F]{14}) ([0-9A-F]{1776})", result)
    if not match:
        raise ValueError("Unexpected response. Upload carelink_rx_c3.ino and close Serial Monitor.")
    return bytes.fromhex(match[1]), bytes.fromhex(match[2])


def show(records):
    print("FICTIONAL TEST DATA | summaries on this band only | no cloud check")
    for rx in records:
        print(f"\n{rx['patient']} | {rx['visit']} | {rx['date']} | {rx['facility']}")
        for med in rx["medicines"]:
            for field in ("name", "strength", "dose", "route", "frequency", "duration"):
                print(f"  {field:10} {med[field]}")
            print()


def operate(port, key, rx=None):
    print("Hold one band flat on the RC522 and keep it still until finished.")
    uid, image = scan(port)
    print("NTAG216 UID", uid.hex().upper())
    if rx is None:
        records = decode(image, key, uid)
        if records:
            show(records)
        else:
            print("Blank. No CareLink summary.")
        return
    records, packet = prepare(image, key, uid, rx)
    print(f"Writing slot {len(records)+1} of 2.")
    result = ask(port, "WRITE "+str(len(records))+packet.hex().upper(), 12)
    if result != "WRITTEN":
        raise ValueError("Write not confirmed. Run read to check.")
    new_uid, check = scan(port, 5)
    expected = PREFIX + image[8:8+len(records)*SLOT] + packet + bytes((1-len(records))*SLOT)
    if new_uid != uid or check != expected or decode(check,key,uid) != records+[rx]:
        raise ValueError("Read-back failed. Check the band against the original.")
    print("SUCCESS: read back and decrypted the saved summary. You can remove the band.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["ports","keygen","check","write","read","setup","pair","auto","watch"])
    parser.add_argument("--port", help="COM5 on the first laptop, or another detected port")
    parser.add_argument("--file", type=Path, default=HERE / "demo.json")
    parser.add_argument("--key", type=Path, default=DEFAULT_KEY)
    args = parser.parse_args()
    if args.action=="ports":
        for p in list_ports.comports():
            print(p.device,p.description)
        return
    if args.action=="keygen":
        args.key.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
        with open(args.key, "xb", opener=lambda name,flags: os.open(name,flags,0o600)) as out:
            out.write(AESGCM.generate_key(bit_length=256))
        print("Created demo key:", args.key)
        print("Copy separately to the authorized reader. Do not generate a second key.")
        return
    rx=None
    if args.action in ("write","check","setup"):
        rx=validate(json.loads(args.file.read_text(encoding="utf-8-sig")))
        print(f"Summary size: {len(pack(rx))}/{LIMIT} bytes.")
        show([rx])
        if args.action=="check":
            return
    if not args.port:
        parser.error("Specify --port COM5 or use ports to check the assigned port.")
    key=args.key.read_bytes()
    if len(key)!=32:
        raise ValueError("Expected a 32-byte demo key.")
    link=None
    if args.action in ("setup","pair"):
        link=input("Paste the wristband link of the matching fictional patient: ").strip()
        dual.patient_code(link)
        if rx:
            print("The link will be public to NFC readers. The summary will be encrypted.")
            print("Place a blank NTAG216 or one carrying that same URL on the RC522.")
        else:
            print("Hold the existing single-visit demo band on the reader.")
    if args.action=="write" and input("Check the demo record and use a spare band. Type WRITE to continue: ").strip()!="WRITE":
        print("Cancelled.")
        return
    with serial.Serial(args.port,115200,timeout=0.5,write_timeout=4) as port:
        time.sleep(1.8)
        port.reset_input_buffer()
        version=ask(port,"PING")
        if version not in ("RX216/1","RX216/2") or (link and version!="RX216/2"):
            raise ValueError("Upload the new dual-mode carelink_rx_c3.ino firmware first.")
        io=sys.modules[__name__]
        if link:
            dual.setup_band(port,key,rx,link,io)
        elif args.action=="write":
            operate(port,key,rx)
        else:
            dual.run(port,key,io,args.action)


if __name__=="__main__":
    try:
        main()
    except InvalidTag:
        sys.exit("Authentication failed. Check the shared key and band. No data displayed.")
    except FileExistsError:
        sys.exit("Key already exists. Keep the existing key.")
    except (OSError, ValueError, serial.SerialException, KeyboardInterrupt, EOFError) as exc:
        sys.exit("Stopped: "+str(exc))
