# CareLink • One NTAG216 for online and offline scans

Use a fictional demo patient. This stand-alone prototype reads one encrypted visit summary and a patient portal link from the same wristband. The computer decides which one to display at scan time. No card mapping, downloaded prescription or local patient database is needed on the receiving laptop.

## 1. Upload once per reader

Use the wiring in README.md. In Arduino IDE, open carelink_rx_c3/carelink_rx_c3.ino from this kit. Select ESP32C3 Dev Module, USB CDC On Boot enabled, and the board port. Upload. This replaces the old scanner firmware. Close Serial Monitor and stop the old PowerShell scanner. Move this reader between laptops, or prepare one reader on each. Use Windows x64. The portable EXE is unsigned. For a source-based installation use the Python instructions below.

## 2. Prepare one wristband

Extract this folder and open PowerShell inside it. Check the COM number. Run keygen only if you don't already have a demo key. Use the same key on both laptops. Keep the key private and transport it separately from the band.

```powershell
.\CareLinkDual.exe ports
.\CareLinkDual.exe keygen
```

Choose ONE of the following commands. Replace COM5 with your port.

**Blank NTAG216 or NTAG216 with an existing CareLink URL written by the original sketch**

```powershell
.\CareLinkDual.exe setup --port COM5 --file .\demo.json
```

Edit a copy of demo.json to reflect your fictional patient. Use the patient's own hospital wristband URL. The program checks the existing URL if present and refuses a different patient or nonempty reserved area. It supports the original short URI format, not every third-party formatting app. If the band has a link but authorization or identity is uncertain, stop.

**Offline demo band with a single visit from the previous kit**

```powershell
.\CareLinkDual.exe pair --port COM5
```

Use the original band.key. Pair reads and preserves the first encrypted visit and uses the second empty slot for an encrypted portal reference. Both functions then work on the USB scanner. This layout has no standard phone URL. Two filled visits are protected against replacement. For a band already set up for both modes, skip enrollment.

For either command, paste the matching fictional patient's Wristband link when asked. Hold the same band flat on the reader. Check the displayed patient and the last eight characters of the patient ID against the intended record before typing LINK and pressing Enter. Keep the band there until SUCCESS. Check the correct patient opens during the first online test. The program cannot verify a manual choice of link against a hospital patient account.

## 3. Use one command every time

```powershell
.\CareLinkDual.exe watch --port COM5
```

Tap one band. When the hospital website responds the default browser opens its patient link. If the connection check fails, the laptop prints the summary stored on the wristband. Lift it away for one second between scans. Press Ctrl+C to stop. Remove the band before switching Wi-Fi and tap again. Use auto in place of watch for one scan. Use read for a forced offline read without a network probe if an online page fails after the initial check.

Laptop B needs a USB reader programmed with the included sketch and the same 32-byte key. The default location is %USERPROFILE%\CareLinkDemo\band.key. Alternatively use a protected drive on B containing the original key and run:

```powershell
.\CareLinkDual.exe ports
.\CareLinkDual.exe watch --port COM7 --key E:\band.key
```

Adjust the drive letter and COM number. The reader authenticates the summary even when online. A wrong key, corrupted data or altered patient link will stop the automatic action. To prove the data is on the wristband, disconnect laptop B from the network and run the reader without either of the JSON examples.

## Design and restrictions

- For new bands the front contains one public NFC URI followed by an NDEF terminator. An NFC phone can read this public link. Anyone nearby with a compatible reader can copy the URL and patient ID. Hospital access checks still apply. The encrypted summary starts at byte 448, page 116. Its maximum JSON size is 408 bytes. Keep a separate original. Existing records are never rotated or modified by setup.
- A standard phone NFC tap opens a URL only. The automatic offline choice runs on the laptop with the USB scanner. Reformatting the wristband or running another writer could destroy the data.
- The scanner checks the configured hospital HTTPS origin with a HEAD request without a patient identifier or user cookies. A response including sign-in redirects or access restrictions can mean the portal is reachable. Failed connectivity, timeouts, server errors or browser-launch failure select the band summary. This check cannot guarantee the staff user can access the page. Sign in as usual. You can always close watch and run read for the local copy.
- The record is static. It can be older than the portal and does not automatically download new prescriptions. The shared demo key permits both reading and writing. No user-level permissions, remote revocation, clinical signatures or independent freshness verification are provided. Use only fictional records and a test band. Close the console after the demo.
- Use a genuine supported NTAG216. A USB card scanner that reports only a four-byte UID cannot run this demo. No conversions of other card types or erasure of full bands.
- To use source files instead of the EXE, install Python 3.12 x64 and run **python -m pip install --no-index --find-links .\wheelhouse -r requirements.txt** in the extracted kit. Replace **.\CareLinkDual.exe** with **python band.py**. Run **python -m unittest -v test_band** for simulated tests. All radio and network test inputs are synthetic.

## Legacy offline-only mode

The old write command is for a separate offline-only experiment. Use setup or pair for dual mode. See README.md for wiring and troubleshooting.
