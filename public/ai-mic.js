// 把话筒声音转成 16 kHz、16 位，每 100 毫秒送出一段。
class Mic extends AudioWorkletProcessor{
  constructor(){super();this.step=sampleRate/16000;this.at=0;this.sum=0;this.n=0;this.out=new Int16Array(1600);this.len=0;this.power=0}
  process([input]){
    const x=input[0]
    if(!x)return true
    for(const v of x){
      this.sum+=v;this.n++;this.at++
      if(this.at<this.step)continue
      this.at-=this.step
      const y=Math.max(-1,Math.min(1,this.sum/this.n))
      this.sum=this.n=0
      this.power+=y*y
      this.out[this.len++]=y*32767
      if(this.len===1600){
        this.port.postMessage({pcm:this.out.buffer,level:Math.sqrt(this.power/1600)},[this.out.buffer])
        this.out=new Int16Array(1600);this.len=0;this.power=0
      }
    }
    return true
  }
}
registerProcessor('ai-mic',Mic)
