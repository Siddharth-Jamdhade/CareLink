# CareLink offline prescription demo

Use fictional records and a spare, empty NTAG216. The example is a stand-alone hardware demonstration. The reader gets the summary from the band over USB. No website, local patient mapping, Wi-Fi, Bluetooth or cloud request is involved. For this experiment a laptop user with the shared demo key can both write and read. The key is never sent to the ESP32 or written to the wristband.

## Hardware and firmware

Use the same programmed board on each laptop in turn, or build two identical units. A second reader is necessary if the board stays at laptop A. An ordinary laptop without a reader cannot scan the band. Do not use your existing portal band. This program refuses a tag with a URL or unfamiliar content. Your original UID scanner and URL writer are separate sketches. Uploading a new sketch changes the ESP32's job. To restore the USB scanner later, upload carelink_rc522_c3.ino from the original hardware folder.

Wire with USB unplugged. Use the current CareLink ESP32-C3 SuperMini pin assignment.

| RC522 | ESP32-C3 |
| --- | --- |
| 3.3V | 3V3 |
| GND | GND |
| SDA / SS | GPIO 7 |
| SCK | GPIO 4 |
| MOSI | GPIO 6 |
| MISO | GPIO 5 |
| RST | GPIO 3 |
| IRQ | Leave open |

1. Connect by USB with a data cable. In Arduino IDE, install **esp32 by Espressif Systems** and **MFRC522 by GithubCommunity**. Tested compilation used ESP32 3.3.12 and MFRC522 1.4.12.
2. Open **carelink_rx_c3/carelink_rx_c3.ino**. Set **ESP32C3 Dev Module**, **USB CDC On Boot → Enabled**, and the board port. Upload once. Press RESET if necessary. Close Serial Monitor, Serial Plotter and other scanner processes.
3. Only the first laptop needs the build tools when you move the same board. If using two boards, flash both in advance. Check USB detection on both computers before disconnecting. A board using a USB serial converter may require its own driver.

## Windows laptop A

Extract the whole package. Open PowerShell in the extracted folder. Use the included 64-bit Windows console program, or follow the Python instructions below. The program is unsigned. Do not disable Windows security protections.

```powershell
.\CareLinkBand.exe ports
.\CareLinkBand.exe keygen
.\CareLinkBand.exe check --file .\demo.json
.\CareLinkBand.exe write --port COM5 --file .\demo.json
```

Replace COM5 with the port shown for your board. Key generation is a one-time operation. The program refuses to overwrite a key. It creates a 32-byte random key at **%USERPROFILE%\CareLinkDemo\band.key**. Keep that file private. Give the authorized second laptop a copy separately using a protected USB drive. Never place it on the band or commit it.

Edit a copy of demo.json for a different synthetic entry. Patient, facility and visit IDs must start with DEMO- and use uppercase letters, digits and hyphens. Use a fresh visit ID. The program checks the field list, date and encoded size. Check the displayed summary, type WRITE, press Enter and hold the band flat over the antenna for the entire operation. Wait for SUCCESS. This means the program read it back and decrypted it. Save the original file separately.

## Windows laptop B, fully offline

Copy the extracted toolkit to this computer. The demo JSONs are optional here. Disconnect from the network. Plug in the programmed board, then use a separate protected drive containing the original key. In this example the drive is E: and the board appears as COM7. Use the actual drive letter and port.

```powershell
.\CareLinkBand.exe ports
.\CareLinkBand.exe read --port COM7 --key E:\band.key
```

Hold the same band on the reader. Check DEMO-001, DEMO-V001, the date, facility and Fictional item A. No prescription JSON or database from laptop A is needed. A different key will fail authentication.

If you want to keep the key on the second test laptop, copy it to the same user-profile location as on A. Do this only on an authorized test device, and avoid overwriting another key.

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\CareLinkDemo" | Out-Null
[System.IO.File]::Copy("E:\band.key", "$env:USERPROFILE\CareLinkDemo\band.key", $false)
.\CareLinkBand.exe read --port COM7
```

## Second visit

On A run the following and keep the same band still. Then read it again on B. Both fictional records should appear.

```powershell
.\CareLinkBand.exe write --port COM5 --file .\demo2.json
```

A third write is refused. This demo has no archive verification, erase command, rotation or automatic cloud sync. Use a fresh band for a new patient. The command does not save a full patient record, verify a doctor's signature, or connect to the Android patient app.

## Python source alternative

On both computers use Python 3.12 x64 for the included Windows wheels. From the extracted kit, without internet:

```powershell
python -m pip install --no-index --find-links .\wheelhouse -r requirements.txt
python -m unittest -v test_band
python band.py ports
```

Replace each occurrence of **.\CareLinkBand.exe** above with **python band.py**. For a source checkout without wheelhouse, install dependencies before going offline with **python -m pip install -r requirements.txt**. On Linux or macOS use your actual serial device path.

## Storage layout and limits

- The band contains two short, independent summaries. Each gets 440 bytes including a four-byte header, a fresh 12-byte random nonce and a 16-byte authentication tag. This leaves 408 bytes of compact UTF-8 JSON per visit. Full-size scans, PDFs, long prescriptions and 12 visits require a different design.
- The first eight bytes contain an empty NDEF marker and reserved bytes. A generic phone tap will not open a link or decrypt the records. A fresh band must be all zeros or the exact empty NDEF marker followed by zeros.
- The firmware identifies NTAG216 by GET_VERSION and capability bytes. User pages are 4 through 225. Slot one uses pages 6 through 115 and slot two uses 116 through 225. It checks locks and protection before writing, compares the previously read UID and image, writes the body first, verifies it, then commits the header and reads again. It does not write the UID, password, lock or configuration pages.
- The laptop uses AES-256-GCM with format version, UID, slot and header bound to each summary. An interrupted write may consume a slot. Authentication failure, unexpected content or a partial slot stops the normal read. Check the saved source and use a fresh demo band. No data is automatically discarded to make room.
- This is a research prototype. Anyone with the shared key and the reader can read or create summaries. A tag can be erased, cloned or rolled back. The band cannot establish identity, consent, clinician authorship, completeness or freshness. Use only fictional data. This design has no hospital-specific access controls or offline revocation.
- NXP reference: https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf

## Troubleshooting

- No port: use a USB data cable, disconnect and reconnect, check Device Manager under Ports and press RESET. A port number can change after flashing.
- Access denied: stop the old PowerShell scanner with Ctrl+C and close Arduino Serial Monitor and Serial Plotter.
- Wrong tag: standard NTAG216 only. The earlier Classic key fob or white card, NTAG213 and NTAG215 are unsupported. Try a fresh unprotected NTAG216. Do not change lock bits.
- No response: check the 3.3 V supply, short wires, solder joints, antenna alignment and CDC setting. Keep metal and extra tags away.
- If the user memory contains a link or factory data that this demo cannot recognize, use a different, confirmed empty test band. Do not erase a band carrying important data.
