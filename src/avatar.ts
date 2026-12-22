// Solo calls use real video tracks without requesting device access.
export function avatar(guest = false): { track: MediaStreamTrack; close: () => void } {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 480
    const c = canvas.getContext('2d')!
    const ink = '#191824'
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

    function draw() {
        const t = reduced ? 0 : performance.now() / 550
        c.fillStyle = guest ? '#b49bff' : '#83d8fa'
        c.fillRect(0, 0, 640, 480)
        c.fillStyle = '#ffffff4a'
        for (let x = 0; x < 640; x += 24) for (let y = 0; y < 480; y += 24) c.fillRect(x, y, 3, 3)
        c.save()
        c.translate(320, 275 + Math.sin(t) * 9)
        c.rotate((guest ? -0.08 : 0.08) + Math.cos(t) * 0.05)
        c.strokeStyle = ink
        c.lineWidth = 7
        c.lineCap = 'round'
        c.lineJoin = 'round'
        function shape(d: string, color: string, line = 7) {
            const path = new Path2D(d)
            c.fillStyle = color
            c.fill(path)
            c.lineWidth = line
            c.stroke(path)
        }
        for (const [x, y, r] of [
            [-183, -98, 1],
            [176, -68, 1.4],
            [198, 61, 0.65],
            [-152, 92, 0.6],
        ]) {
            c.save()
            c.translate(x, y)
            c.scale(r, r)
            shape('M0 -32 Q4 -4 27 0 Q4 4 0 32 Q-4 4 -27 0 Q-4 -4 0 -32Z', '#ffdd39', 4)
            c.restore()
        }
        const head =
            'M-67 -62 C-151 -218 -42 -246 -12 -79 L12 -79 C32 -250 150 -211 68 -62 C172 13 97 105 0 98 C-112 101 -161 4 -67 -62Z'
        c.strokeStyle = 'white'
        shape(head, 'white', 25)
        c.strokeStyle = ink
        shape(head, guest ? '#ffdb58' : '#fffaeb')
        for (const sign of [-1, 1]) {
            c.save()
            c.scale(sign, 1)
            shape('M38 -88 Q59 -172 67 -151 Q73 -142 51 -84Z', '#ff88ac', 4)
            c.fillStyle = '#ff88ac'
            c.beginPath()
            c.ellipse(69, 34, 19, 11, 0, 0, Math.PI * 2)
            c.fill()
            if (guest) {
                shape('M5 -10 H91 Q84 75 5 11Z', ink, 4)
                c.fillStyle = 'white'
                c.fillRect(42, -3, 10, 14)
            } else {
                c.fillStyle = ink
                c.beginPath()
                c.ellipse(43, 5, 8, Math.sin(t * 1.4) > 0.975 ? 2 : 17, 0, 0, Math.PI * 2)
                c.fill()
            }
            shape('M0 26 Q9 52 26 32', 'transparent', 6)
            c.restore()
        }
        shape('M-7 19 H7 L0 26Z', ink, 5)
        c.restore()
    }
    draw()
    const track = canvas.captureStream(10).getVideoTracks()[0]
    const timer = setInterval(draw, reduced ? 1000 : 100)
    return {
        track,
        close() {
            clearInterval(timer)
            track.stop()
        },
    }
}
