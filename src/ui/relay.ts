/**
 * Mã trong khung cách ly (sandbox.ts). Khung chỉ chuyển từng lời gọi một, lời sau đợi lời trước xong, nên mã của AI không thể làm ngập cửa sổ chính.
 * Để riêng vì vite.config.ts băm chuỗi này: đó là đoạn script chèn thẳng duy nhất mà CSP của trang cho chạy.
 */
export const RELAY = `
let w,q=[],busy=false;const up=m=>parent.postMessage(m,'*'),next=()=>{if(!busy&&q.length){busy=true;up(q.shift())}};
addEventListener('message',e=>{if(e.source!==parent)return;const m=e.data;
if(m.src!==undefined){w=new Worker(URL.createObjectURL(new Blob([m.src],{type:'text/javascript'})));w.onmessage=e=>{q.push(e.data);next()};w.onerror=e=>{e.preventDefault();q.push({k:'fail',s:String(e.message),line:e.lineno});next()}}
else{if(m.id!==undefined)w.postMessage(m);busy=false;next()}});up({k:'ready'});`;
