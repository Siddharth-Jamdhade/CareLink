const hospital='https://carelink-hospital-portal-sj.jamdhadesiddharth69.chatgpt.site'
const openReader=hash=>chrome.tabs.create({url:chrome.runtime.getURL('reader.html'+hash)})
chrome.action.onClicked.addListener(()=>openReader(''))
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(sender.id!==chrome.runtime.id || sender.frameId!==0 || !sender.url)return
  const page=new URL(sender.url)
  if(page.origin!==hospital || !['band','write'].includes(msg?.mode) ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(msg.id))return
  openReader('#'+msg.mode+'='+msg.id).then(()=>reply(true),()=>reply(false))
  return true
})
