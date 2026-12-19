// The canvas contains only the 3D scene. HUD, rider names, microphone
// streams and remote voice elements are deliberately outside this mix.
export class ClipRecorder {
  constructor(canvas, audio, button, notify) {
    Object.assign(this, { canvas, audio, button, notify })
    button.onclick = () => this.toggle()
    button.hidden = !canvas.captureStream || !window.MediaRecorder
  }

  toggle() {
    if (this.recorder) return this.stop()
    if (this.button.hidden) return this.notify('This browser cannot record clips.')
    const chunks = []
    let stream, output, recorder
    const cleanup = () => {
      clearInterval(this.timer)
      this.recorder = null
      this.button.classList.remove('recording')
      this.button.setAttribute('aria-pressed','false')
      this.button.setAttribute('aria-label','Record clip')
      this.button.title = 'Record up to 30 seconds (R)'
      if (output) this.audio.master.disconnect(output)
      for (const track of stream?.getTracks() || []) track.stop()
    }
    try {
      stream = this.canvas.captureStream(30)
      if (this.audio.enabled && this.audio.ctx?.createMediaStreamDestination) {
        output = this.audio.ctx.createMediaStreamDestination()
        this.audio.master.connect(output)
        stream.addTrack(output.stream.getAudioTracks()[0])
      }
      const mimeType = ['video/mp4;codecs=avc1.42E028,mp4a.40.2', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
        .find(type => MediaRecorder.isTypeSupported(type))
      recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 8_000_000 })
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
      recorder.onstop = () => {
        cleanup()
        if (!chunks.length) return this.notify('No frames captured. Try a longer ride.')
        const type = chunks[0].type || recorder.mimeType
        const url = URL.createObjectURL(new Blob(chunks, { type }))
        const link = document.createElement('a')
        link.href = url
        link.download = 'Apex-Ride-' + Date.now() + (type.includes('mp4') ? '.mp4' : '.webm')
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 60000)
        this.notify('Clip ready. Check your downloads.')
      }
      recorder.start(1000)
      this.recorder = recorder
      this.button.classList.add('recording')
      this.button.setAttribute('aria-pressed','true')
      this.button.setAttribute('aria-label','Stop and save clip')
      this.button.title = 'Stop and save (R)'
      const started = performance.now()
      const tick = () => {
        const seconds = Math.ceil(30 - (performance.now() - started) / 1000)
        if (seconds <= 0) return this.stop()
        this.button.querySelector('span').textContent = seconds
      }
      tick()
      this.timer = setInterval(tick, 200)
      this.notify('Recording for up to 30s. Voice chat excluded. Press R to save early.')
    } catch {
      cleanup()
      this.notify('Recording unavailable. Try another browser or lower graphics.')
    }
  }

  stop() {
    if (this.recorder?.state === 'recording') this.recorder.stop()
  }
}
