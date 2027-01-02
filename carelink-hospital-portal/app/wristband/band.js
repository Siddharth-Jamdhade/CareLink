// Wire format shared with hardware/offline_rx/dual.py. Only the laptop sees the key.
export const origin = 'https://carelink-hospital-portal-sj.jamdhadesiddharth69.chatgpt.site'
export const isID = id => typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)
const bytes = text => new TextEncoder().encode(text)
const text = b => new TextDecoder('utf-8',{fatal:true}).decode(b)
const join = (...arrays) => Uint8Array.from(arrays.flatMap(a=>Array.from(a)))
const hex = a => Array.from(a,b=>b.toString(16).padStart(2,'0')).join('').toUpperCase()
const unhex = s => Uint8Array.from(s.match(/../g),v=>parseInt(v,16))
const equal = (a,b) => a.length===b.length && a.every((v,i)=>v===b[i])
const empty = a => !a.some(Boolean)
const prefix = Uint8Array.of(3,0,254,0,0,0,0,0)
const aad = (uid,link,header) => join(bytes('CareLink-Dual-v1'),uid,link,header)
const sha = async a => new Uint8Array(await crypto.subtle.digest('SHA-256',a))
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms))
export const columns = ['name','strength','dose','route','frequency','duration']

function requireThat(test,message) {
  if (!test) throw Error(message)
}

export function encodeSummary(rx) {
  const fields = (v,keys) => v && typeof v==='object' && Object.keys(v).length===keys.length &&
    keys.every(k=>typeof v[k]==='string' && v[k].trim() && !/[\p{C}\p{Zl}\p{Zp}]/u.test(v[k]))
  requireThat(rx && Object.keys(rx).length===5 && ['patient','visit','facility'].every(k=>
    typeof rx[k]==='string' && /^DEMO-[A-Z0-9-]{1,40}$/.test(rx[k])),
    'Use the five fields from demo.json and fictional DEMO- codes.')
  requireThat(typeof rx.date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(rx.date) &&
    Number.isFinite(Date.parse(rx.date)) && new Date(rx.date).toISOString().slice(0,10)===rx.date,
    'Enter a valid visit date as YYYY-MM-DD.')
  requireThat(Array.isArray(rx.medicines) && rx.medicines.length && rx.medicines.every(m=>fields(m,columns)),
    'Every item needs all six text fields in demo.json.')
  const data=bytes(JSON.stringify(rx))
  requireThat(data.length<=408,'Summary needs '+data.length+' bytes. The limit is 408. Nothing was truncated.')
  return data
}

function makeLink(id) {
  requireThat(isID(id),'Open a registered demo patient first.')
  const raw=bytes(origin+'/?patient='+id+'&view=portal&source=nfc')
  const link=new Uint8Array(448)
  link.set(join([3,raw.length+5,209,1,raw.length+1,85,0],raw,[254]))
  return link
}

function linkedID(link) {
  const n=link[1]
  requireThat(n>=6 && n<=245 && equal(link.slice(0,7),[3,n,209,1,n-4,85,0]) &&
    link[n+2]===254 && empty(link.slice(n+3)),'Unknown link format. Use a prepared dual-mode band.')
  const url=new URL(text(link.slice(7,n+2)))
  const q=url.searchParams
  const id=q.get('patient')
  requireThat(url.origin===origin && !url.username && !url.password && url.pathname==='/' && !url.hash &&
    isID(id) && q.get('view')==='portal' && (!q.has('source') || q.get('source')==='nfc') &&
    Array.from(q).length===(q.has('source')?3:2),'Unrecognized portal link.')
  return id
}

async function openPacket(packet,key,context) {
  const n=packet[2]*256+packet[3]
  requireThat(packet[0]===82 && packet[1]===88 && n>=29 && n<=436 && empty(packet.slice(n+4)),
    'Missing or incomplete summary. Check the original record.')
  try {
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:packet.slice(4,16),
      additionalData:context},key,packet.slice(16,4+n))
    return text(plain)
  } catch {
    throw Error('Could not authenticate the band. Check the key and band contents.')
  }
}

export async function decode({uid,image},key,expected) {
  const link=image.slice(0,448), packet=image.slice(448)
  let id,plain
  if(equal(link.slice(0,8),prefix)) {
    // Older single-visit kits use a protected patient reference in the second slot.
    id=await openPacket(packet,key,join(bytes('CareLink-Linked-v1'),uid,await sha(link),packet.slice(0,4)))
    requireThat(isID(id),'Use pair on the original single-visit band first.')
    plain=await openPacket(link.slice(8),key,join(bytes('CareLink-Rx-v1'),uid,[0],link.slice(8,12)))
  } else {
    id=linkedID(link)
    plain=await openPacket(packet,key,aad(uid,link,packet.slice(0,4)))
  }
  requireThat(!expected || id===expected,'Different patient. No prescription displayed. Check the band and profile.')
  const rx=JSON.parse(plain)
  encodeSummary(rx)
  return {id,rx}
}

async function scan(ask) {
  for(let i=0;i<40;i++) {
    const line=await ask('READ')
    if(line==='NO_TAG') {await wait(250);continue}
    const result=/^TAG ([0-9A-F]{14}) ([0-9A-F]{1776})$/.exec(line)
    requireThat(result,'Unexpected reader response. Check the firmware.')
    return {uid:unhex(result[1]),image:unhex(result[2])}
  }
  throw Error('No band found. Hold one NTAG216 flat on the reader and try again.')
}

export async function transfer(ask,key,expected,rx=null,confirmWrite=()=>false) {
  const first=await scan(ask)
  if(!rx) return decode(first,key,expected)
  const {uid,image}=first
  const data=encodeSummary(rx)
  const fresh=empty(image) || (equal(image.slice(0,8),prefix) && empty(image.slice(8)))
  const link=fresh?makeLink(expected):image.slice(0,448)
  requireThat(empty(image.slice(448)),'Summary area occupied. Nothing was replaced.')
  requireThat(linkedID(link)===expected,'Existing link belongs to another patient. No write.')
  const size=data.length+28, header=[82,88,size>>8,size&255]
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(uid,link,header)},key,data)
  const payload=new Uint8Array(440)
  payload.set(join(header,iv,new Uint8Array(body)))
  requireThat(confirmWrite(hex(uid)),'Cancelled before writing.')
  async function write(slot,packet,after) {
    requireThat(await ask('WRITE '+slot+hex(packet),12000)==='WRITTEN','Write unconfirmed. Read again.')
    const check=await scan(ask)
    requireThat(equal(check.uid,uid) && equal(check.image,after),'Read-back failed. Do not rely on this band.')
    return check
  }
  if(fresh) await write('U',link.slice(0,440),join(link,new Uint8Array(440)))
  const result=await decode(await write('1',payload,join(link,payload)),key,expected)
  requireThat(equal(encodeSummary(result.rx),data),'Summary verification failed.')
  return result
}

export async function useReader(file,expected,rx,confirmWrite,progress) {
  requireThat(navigator.serial && crypto.subtle,'Open in desktop Chrome with Web Serial enabled.')
  requireThat(file && file.size===32,'Choose the original 32-byte band.key file.')
  const port=await navigator.serial.requestPort()
  const raw=new Uint8Array(await file.arrayBuffer())
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
  raw.fill(0)
  await port.open({baudRate:115200,bufferSize:4096})
  let reader,writer
  try {
    await wait(1800)
    reader=port.readable.getReader()
    writer=port.writable.getWriter()
    let pending=''
    async function ask(cmd,ms=5000) {
      const timeout=setTimeout(()=>{reader.cancel().catch(()=>{});writer.abort().catch(()=>{})},ms)
      try {
        await writer.write(bytes(cmd+'\n'))
        while(true) {
          if(!pending.includes('\n')) {
            const {value,done}=await reader.read()
            requireThat(!done,'USB timeout. Check the port and reset the board.')
            pending+=text(value)
            requireThat(pending.length<4096,'Unexpected USB response.')
            continue
          }
          const end=pending.indexOf('\n')
          const line=pending.slice(0,end).trim()
          pending=pending.slice(end+1)
          if(line.startsWith('ERR ')) throw Error(line.slice(4))
          if(cmd==='PING' && !line.startsWith('RX216/')) continue
          return line
        }
      } finally {clearTimeout(timeout)}
    }
    requireThat(await ask('PING')==='RX216/2','Upload the dual-mode sketch and close Serial Monitor.')
    progress('Hold one band still on the RC522 until the result appears.')
    return await transfer(ask,key,expected,rx,confirmWrite)
  } finally {
    reader?.releaseLock()
    writer?.releaseLock()
    await port.close()
  }
}
