# CareLink | One band, two prescription sources

Use a **fictional patient**, a test NTAG216 and desktop Chrome on Windows. This is a demonstration. The kit includes no key or patient records. You can use the same reader on both laptops.

| Choice in Patient overview | What happens |
| --- | --- |
| Yes · Cloud | Requests the selected patient's prescription uploads and reviewed medication fields or structured clinician entries from the signed-in hospital portal. Choose Open original for the PDF or image. |
| No internet · Band | Opens a local USB reader tab. It checks that the scanned band belongs to this profile and shows its saved summary. |
| Save to band | Opens a local writer tab with the selected portal patient ID. You supply a short fictional summary and approve the write. |

The buttons are added by the included Chrome extension on computers where it is installed. The public site has not been redeployed. The local portal source also contains the selector. No Android update is required. The reader tab blocks network connections. If you start offline, use the pinned extension as described in step 6.

## 1. Wire the reader with USB unplugged

| RC522 | ESP32-C3 SuperMini |
| --- | --- |
| 3.3V | 3V3 |
| GND | GND |
| SDA / SS | GPIO 7 |
| SCK | GPIO 4 |
| MOSI | GPIO 6 |
| MISO | GPIO 5 |
| RST | GPIO 3 |
| IRQ | Leave unconnected |

Use a writable NTAG216 wristband. An old four-byte UID card that opens the site by laptop lookup cannot store this format. Do not use the old auto-writing sketch, a phone formatting tool, or the offline-only write command on this band.

## 2. Upload the dual firmware once per reader

1. Extract the ZIP into a permanent folder. Plug the ESP32-C3 in with a USB data cable. If this reader already runs CareLink RX216/2, skip the upload.
2. In Arduino IDE install **esp32 by Espressif Systems** in Boards Manager and **MFRC522 by GithubCommunity** in Library Manager. The previous dual build used 3.3.12 and 1.4.12 respectively.
3. Open **carelink_rx_c3/carelink_rx_c3.ino**. Select **ESP32C3 Dev Module**, **USB CDC On Boot → Enabled**, then the correct COM port. Upload. This replaces the old sketch.
4. Close Arduino Serial Monitor, Serial Plotter, the old scanner and any running watch command. Only one application can use the serial port at a time.

## 3. Install the portal buttons

1. In desktop Chrome open **chrome://extensions** and enable **Developer mode**. Select **Load unpacked** and choose the extracted **Extension** folder containing manifest.json. Leave that folder in place.
2. Use Chrome's extensions menu to pin **CareLink Prescription Reader**. The toolbar icon opens a standalone reader with no internet connection. Do this on each laptop before the demo.
3. Refresh the [hospital portal](https://carelink-hospital-portal-sj.jamdhadesiddharth69.chatgpt.site/), sign in as authorized hospital staff and open a registered fictional patient. The portal's built-in sample and archived profiles are excluded.
4. Look under **Patient overview** for **Prescriptions**. Check that the patient code begins with CL- and matches the first eight characters of the patient ID in the address bar. The controls appear on the overview, outside History & visits.

## 4. Make one key and prepare the fictional summary

On laptop A, open the extracted directory in File Explorer, type powershell in the address bar and press Enter. The included CareLinkDual.exe is an unsigned Windows x64 demo utility. Leave Windows security protections enabled. If you have the original demo key, skip keygen and continue using that key.

~~~powershell
.\CareLinkDual.exe ports
.\CareLinkDual.exe keygen
~~~

**Key location** — %USERPROFILE%\CareLinkDemo\band.key

Keep this key private. Transfer the **same** key separately to the authorized second laptop, for example on an encrypted USB drive. The file picker accepts it from that drive. Never upload it, include it with shared code, or save it on a wristband. Anyone holding the key and compatible hardware can read demo copies and create them. If the key is lost, the encrypted summary cannot be recovered using a new key.

1. Copy **demo.json** to **visit.local.json**. Edit the copy in Notepad and save as UTF-8. Keep the field names and JSON punctuation. The original demo.json also works unchanged for a matching fictional setup.
2. Use DEMO- followed by uppercase letters, digits or hyphens for the fictional patient, visit and facility codes. Enter the visit date as YYYY-MM-DD. Enter each fictional item's name, strength, dose, route, frequency and duration. Compare every value with the intended fictional source. No prescription is inferred or automatically copied from a PDF.
3. Optional size check in the extracted folder, for the edited copy only.

~~~powershell
.\CareLinkDual.exe check --file .\visit.local.json
~~~

The NTAG216 has 888 user bytes. The first 448 bytes hold the public NFC link and padding. The remaining 440 bytes hold one encrypted summary, including its header, nonce and authentication tag. Compact UTF-8 JSON can occupy **408 bytes**. Full files do not fit. Oversized summaries are rejected. Do not omit necessary information to make a prescription fit.

## 5. Save to the physical wristband

1. In the correct registered fictional patient's overview click **Save to band**. Switch to the new CareLink reader tab. Check the expected CL- code and last eight ID characters. The extension takes the ID from this profile.
2. Select the JSON you prepared. Confirm the preview shows the correct visit, date and details. The program cannot determine whether a manual transcription belongs to this patient. Check before writing.
3. Choose the original **band.key**. Put one blank NTAG216 flat on the RC522. Click **Connect & write**, select the ESP32 port such as COM5, and click **Connect**.
4. Compare the displayed identifiers and accept the confirmation only for a match. Hold the same band still until **Saved and verified** appears. This writes the public link, encrypts the summary, then reads back and checks both. The key stays off the band.
5. Remove the band, close the writer tab and test a fresh offline read. A band that already has both parts needs no second write. An existing compatible URL-only band for the same patient is accepted. Changed bands, different links, unknown formats, interrupted writes or occupied summary areas can be refused. For an earlier offline-only band with one visit see DUAL-MODE.md for the pair command.

The stored copy is a snapshot. Editing the portal does not update it. This kit deliberately does not replace an occupied summary. For a later demo visit use a fresh test band and set the old one aside. A phone can copy the public URL and patient identifier. Hospital sign-in still applies. The offline reader is a shared-key demonstration with no staff login, revocation or clinical authorization. Never use real patient details.

## 6. Test both sources and the second laptop

- **Online** — Sign in, open the registered test patient and click **Yes · Cloud**. If there are no prescriptions, use **Add Records**, select **Prescription** as visit type, and upload a fictional PDF or image. Follow your usual review process. Choose **Yes · Cloud** again. A listed original alone does not establish review or approval. Free-text consultation notes are not treated as prescriptions.
- **Portal already open, Wi-Fi off** — Keep the overview open and click **No internet · Band**. In the reader tab select **band.key**, click **Connect & read**, choose the ESP32 port, and hold the band still. A different patient must be refused. Check the saved visit date and patient code. Clear the result or close the tab after reading.
- **Starting fully offline** — Move the flashed reader to laptop B, or use another flashed reader. Laptop B needs only the installed extension, reader and correct key. It does not need the JSON, hospital login for the offline demo, Python or a local record database. Disable Wi-Fi and disconnect Ethernet. Click the pinned **CareLink Prescription Reader** icon. Select the same key, click **Connect & read**, choose the port on this laptop and present the band. This standalone scan has no patient selected to compare against. Check the displayed portal and demo codes independently.
- **Cloud unavailable** — If a cloud request fails, manually choose the band. There is no silent substitution of an older copy. A cold browser cannot load the remote hospital portal offline. Use the extension icon.
- **Automatic scanner alternative** — The older watch command remains available separately. Stop it with Ctrl+C before using the browser reader. It opens the portal when reachable and prints the band summary in PowerShell when unreachable.

## Troubleshooting

| Problem | Action |
| --- | --- |
| Buttons missing | Check the extension is enabled for this exact hospital site in the same Chrome profile. Refresh, open an active registered patient and return to Patient overview. The extension depends on the existing portal layout. |
| COM port missing or busy | Close all other scanners and serial tools. Use a USB data cable, check Device Manager and unplug/reconnect. The port may differ on laptop B. |
| Timeout or wrong firmware | Recheck USB CDC On Boot, upload the included sketch and press RESET. |
| Incorrect tag or read failure | Check the wiring and the NTAG216 model. Hold one band against the antenna, away from other tags or metal. |
| Authentication failed | Use the original 32-byte key and check the band. Do not reformat it. |
| Interrupted write | Keep the original JSON. Try an independent read and treat any unconfirmed content as unusable. Use a new test band if necessary. |

### Optional terminal fallback

Open PowerShell in the extracted folder. Use **setup** only if you have not already saved the band. Paste the same test patient's Wristband link and type LINK after checking both IDs. Run **read** to force an offline check. Adjust the COM port and key path on the second laptop.

~~~powershell
.\CareLinkDual.exe setup --port COM5 --file .\demo.json
.\CareLinkDual.exe read --port COM5
.\CareLinkDual.exe read --port COM7 --key E:\band.key
~~~

[Chrome extension installation](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world) · [Web Serial](https://developer.chrome.com/docs/capabilities/serial) · [NXP NTAG216 memory](https://www.nxp.com/products/NTAG213_215_216)
