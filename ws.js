'use strict'
// 最小的 WebSocket 服务端，只用 Node 自带模块。支持文本、二进制、分片、心跳和关闭。
const {createHash}=require('node:crypto')
const {EventEmitter}=require('node:events')
const LIMIT=512*1024
function accept(req,socket){
  const key=req.headers['sec-websocket-key']
  if(!/^websocket$/i.test(req.headers.upgrade||'')||typeof key!=='string'||req.headers['sec-websocket-version']!=='13'){
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');return null
  }
  const hash=createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+hash+'\r\n\r\n')
  socket.setNoDelay(true)
  const ws=new EventEmitter()
  let buffer=Buffer.alloc(0),parts=[],kind=0,open=true
  function frame(op,data){
    if(!open||socket.destroyed)return
    const n=data.length,head=n<126?Buffer.from([0x80|op,n]):n<65536?Buffer.from([0x80|op,126,n>>8,n&255]):Buffer.alloc(10)
    if(n>=65536){head[0]=0x80|op;head[1]=127;head.writeBigUInt64BE(BigInt(n),2)}
    socket.write(Buffer.concat([head,data]))
  }
  ws.send=data=>frame(Buffer.isBuffer(data)?2:1,Buffer.isBuffer(data)?data:Buffer.from(data))
  ws.close=(code=1000)=>{
    if(!open)return
    const b=Buffer.alloc(2);b.writeUInt16BE(code)
    frame(8,b);open=false;socket.end();ws.emit('close')
  }
  const gone=()=>{if(open){open=false;socket.destroy();ws.emit('close')}}
  socket.on('close',gone);socket.on('error',gone)
  function data(chunk){
    buffer=Buffer.concat([buffer,chunk])
    while(open&&buffer.length>=2){
      const op=buffer[0]&15,fin=buffer[0]&128
      let size=buffer[1]&127,at=2
      if(!(buffer[1]&128))return ws.close(1002)
      if(size===126){if(buffer.length<4)return;size=buffer.readUInt16BE(2);at=4}
      else if(size===127){if(buffer.length<10)return;const big=buffer.readBigUInt64BE(2);if(big>BigInt(LIMIT))return ws.close(1009);size=Number(big);at=10}
      if(size>LIMIT)return ws.close(1009)
      if(buffer.length<at+4+size)return
      const mask=buffer.subarray(at,at+4),body=Buffer.from(buffer.subarray(at+4,at+4+size))
      for(let i=0;i<size;i++)body[i]^=mask[i&3]
      buffer=buffer.subarray(at+4+size)
      if(op===8)return ws.close(1000)
      if(op===9){frame(10,body);continue}
      if(op===10)continue
      if(op)kind=op
      parts.push(body)
      if(parts.reduce((n,p)=>n+p.length,0)>LIMIT)return ws.close(1009)
      if(fin){const all=Buffer.concat(parts);parts=[];ws.emit('message',kind===2?all:all.toString(),kind===2)}
    }
  }
  socket.on('data',data)
  return ws
}
module.exports={accept}
