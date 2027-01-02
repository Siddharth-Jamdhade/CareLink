// CareLink dual demo: preserve a short NDEF link and append one encrypted summary.
// ESP32C3 Dev Module, USB CDC On Boot Enabled, MFRC522 1.4.12.
#include <SPI.h>
#include <MFRC522.h>
#include <string.h>

MFRC522 rc(7, 3);  // SS, RST
constexpr int SLOT = 440, SIZE = 888;
byte image[SIZE], previous[SIZE], payload[SLOT], previousUid[7];
const byte emptyNdef[4] = {3, 0, 0xfe, 0};
bool ready = false, scanned = false;
char line[930];
size_t used = 0;
bool overflow = false;

bool read16(byte page, byte *dest) {
  byte buf[18], n = sizeof buf;
  if (rc.MIFARE_Read(page, buf, &n) != MFRC522::STATUS_OK || n != 18) return false;
  memcpy(dest, buf, 16);
  return true;
}

bool identify() {
  if (rc.uid.size != 7 || rc.PICC_GetType(rc.uid.sak) != MFRC522::PICC_TYPE_MIFARE_UL) {
    Serial.printf("ERR UID length %u, SAK %02X. This tag does not match NTAG216. Use a 7-byte UID NTAG216.\n",rc.uid.size,rc.uid.sak);
    return false;
  }
  byte cmd[3] = {0x60}, reply[10], n = sizeof reply;
  const byte version[] = {0, 4, 4, 2, 1, 0, 0x13, 3};
  if (rc.PCD_CalculateCRC(cmd, 1, cmd+1) != MFRC522::STATUS_OK) {
    Serial.println("ERR RC522 CRC calculation failed. Check wiring and 3.3V supply.");
    return false;
  }
  auto status=rc.PCD_TransceiveData(cmd, 3, reply, &n, nullptr, 0, true);
  if (status != MFRC522::STATUS_OK || n != 10) {
    Serial.printf("ERR GET_VERSION failed (status %u, length %u). Reposition band or check chip model.\n",status,n);
    return false;
  }
  if (memcmp(reply,version,8)) {
    Serial.print("ERR Expected NTAG216. Chip version ");
    printHex(reply,8);
    if (reply[1]==4 && reply[2]==4 && reply[6]==0x0f) Serial.print(" (NTAG213 size)");
    if (reply[1]==4 && reply[2]==4 && reply[6]==0x11) Serial.print(" (NTAG215 size)");
    Serial.println(". Use an NTAG216.");
    return false;
  }
  byte first[16];
  const byte cc[] = {0xe1, 0x10, 0x6d, 0};
  if (!read16(0, first)) {
    Serial.println("ERR NTAG216 detected. Header read failed. Hold band flat and retry.");
    return false;
  }
  if (memcmp(first+12,cc,4)) {
    Serial.print("ERR NTAG216 capability bytes ");
    printHex(first+12,4);
    Serial.println(". Expected E1106D00. Use a standard writable NTAG216.");
    return false;
  }
  return true;
}

bool readImage() {
  // Last READ starts on 222 so it ends at 225, before the dynamic locks.
  for (int p=4; p<=220; p+=4) if (!read16(p, image+4*(p-4))) return false;
  return read16(222, image+SIZE-16);
}

bool writable() {
  byte first[16], locks[16];
  if (!read16(0, first) || !read16(226, locks)) return false;
  // No static locks, dynamic locks or password-protected region.
  return !first[10] && !first[11] && !locks[0] && !locks[1] && !locks[2] && locks[7]==0xff;
}

bool putPage(int page, const byte *data) {
  if (page < 4 || page > 225) return false;
  byte tmp[4];
  memcpy(tmp, data, 4);
  return rc.MIFARE_Ultralight_Write(byte(page), tmp, 4) == MFRC522::STATUS_OK;
}

bool emptyBytes(const byte *p, int n) {
  for (int i=0; i<n; ++i) if (p[i]) return false;
  return true;
}

bool uriPrefix(const byte *p, int capacity=448) {
  const int size=p[1];
  return p[0]==3 && size>=6 && size<=245 && p[2]==0xd1 && p[3]==1 &&
    p[4]==size-4 && p[5]=='U' && p[6]==0 && p[size+2]==0xfe &&
    emptyBytes(p+size+3,capacity-size-3);
}

// Create a URI only on a completely blank band. No replacement or erasure.
bool writeLink() {
  if (!uriPrefix(payload,SLOT) || !emptyBytes(image+4,SIZE-4) ||
      (memcmp(image,emptyNdef,4) && !emptyBytes(image,4))) return false;
  if (!putPage(4,emptyNdef)) return false;
  for (int i=4;i<payload[1]+3;i+=4) {
    if (!putPage(4+i/4,payload+i)) return false;
    delay(2);
  }
  memcpy(previous,emptyNdef,4);
  memcpy(previous+4,payload+4,SLOT-4);
  if (!readImage() || memcmp(image,previous,SIZE)) return false;
  if (!putPage(4,payload)) return false;
  delay(3);
  memcpy(previous,payload,4);
  return readImage() && !memcmp(image,previous,SIZE);
}

bool appendSlot(int slot) {
  const int offset = 8+slot*SLOT;
  const int page = 4+offset/4;
  int length = (int(payload[2])<<8) | payload[3];
  if (payload[0]!='R' || payload[1]!='X' || length<29 || length>SLOT-4) return false;
  if (!emptyBytes(image+offset,SLOT)) return false;
  const bool linked = slot==1 && uriPrefix(image);
  if (!linked && !emptyBytes(image+4,4)) return false;
  if (slot==0) {
    if (!emptyBytes(image+4,SIZE-4)) return false;
    if (memcmp(image,emptyNdef,4)) {
      if (!emptyBytes(image,4) || !putPage(4,emptyNdef)) return false;
      memcpy(image,emptyNdef,4);
    }
  } else if (!linked && (memcmp(image,emptyNdef,4) || image[8]!='R' || image[9]!='X')) return false;
  // Leave header empty until every body page has been read back successfully.
  for (int i=4;i<length+4;i+=4) {
    if (!putPage(page+i/4,payload+i)) return false;
    delay(2);
  }
  memcpy(image+offset,payload,SLOT);
  memcpy(previous,image,SIZE);
  memset(previous+offset,0,4);
  if (!readImage() || memcmp(image,previous,SIZE)) return false;
  if (!putPage(page,payload)) return false;
  delay(3);
  memcpy(previous+offset,payload,4);
  return readImage() && !memcmp(image,previous,SIZE);
}

void printHex(const byte *data, int n) {
  static const char digits[]="0123456789ABCDEF";
  static char out[SIZE*2+1];
  for (int i=0;i<n;i++) {
    out[i*2]=digits[data[i]>>4];
    out[i*2+1]=digits[data[i]&15];
  }
  out[n*2]=0;
  Serial.print(out);
}

int nibble(char c) {
  if (c>='0' && c<='9') return c-'0';
  if (c>='A' && c<='F') return c-'A'+10;
  return -1;
}

void respond(const char *s) {
  if (!strcmp(s,"PING")) {Serial.println(ready?"RX216/2":"ERR Check RC522 power, wiring and reset.");return;}
  bool reading = !strcmp(s,"READ");
  int slot = -1;
  if (!reading) {
    if (!scanned || strlen(s)!=7+2*SLOT || strncmp(s,"WRITE ",6) || (s[6]!='0' && s[6]!='1' && s[6]!='U')) {
      Serial.println("ERR Expected READ before WRITE.");return;
    }
    slot=s[6]=='U'?2:s[6]-'0';
    for(int i=0;i<SLOT;i++) {
      int hi=nibble(s[7+i*2]), lo=nibble(s[8+i*2]);
      if (hi<0 || lo<0) { Serial.println("ERR Bad packet.");return; }
      payload[i]=byte((hi<<4)|lo);
    }
  }
  bool hadScan=scanned;
  scanned=false;
  if (!ready) {Serial.println("ERR Check RC522 wiring.");return;}
  // Reset RF field between commands, including a second read while the band stays put.
  rc.PCD_AntennaOff(); delay(12); rc.PCD_AntennaOn(); delay(15);
  byte atqa[2], size=2;
  auto status=rc.PICC_WakeupA(atqa,&size);
  if (status==MFRC522::STATUS_TIMEOUT) {Serial.println("NO_TAG");return;}
  if (status!=MFRC522::STATUS_OK || !rc.PICC_ReadCardSerial()) {
    Serial.println("ERR Present one band and hold still.");return;
  }
  if (!identify()) {
    rc.PICC_HaltA();
    rc.PCD_StopCrypto1();
    return;
  }
  if (!readImage()) Serial.println("ERR Read failed. Hold the band still and retry.");
  else if (reading) {
    memcpy(previous,image,SIZE);
    memcpy(previousUid,rc.uid.uidByte,7);
    scanned=true;
    Serial.print("TAG ");printHex(previousUid,7);Serial.print(" ");printHex(previous,SIZE);Serial.println();
  } else if (!hadScan || memcmp(previousUid,rc.uid.uidByte,7) || memcmp(image,previous,SIZE))
    Serial.println("ERR Band or contents changed. Start again.");
  else if (!writable()) Serial.println("ERR Locked or protected tag. Use a blank NTAG216.");
  else if (!(slot==2 ? writeLink() : appendSlot(slot))) Serial.println("ERR Write incomplete or refused. Do not rely on this band. Read again.");
  else Serial.println("WRITTEN");
  rc.PICC_HaltA();
  rc.PCD_StopCrypto1();
}

void setup() {
  Serial.begin(115200);
  SPI.begin(4,5,6,7);
  rc.PCD_Init();
  delay(60);
  byte version=rc.PCD_ReadRegister(MFRC522::VersionReg);
  ready=version!=0 && version!=0xff;
}
void loop() {
  while (Serial.available()) {
    int ch=Serial.read();
    if (ch<0 || ch=='\r') continue;
    if (ch=='\n') {
      line[used]=0;
      if (overflow) Serial.println("ERR Line too long.");
      else if (used) respond(line);
      used=0; overflow=false;
    } else if (used<sizeof(line)-1) line[used++]=char(ch);
    else overflow=true;
  }
  delay(1);
}
