import { decode, type Packet } from './conversation.ts'
import { avatar } from './avatar.ts'

export interface Media {
    video: MediaStreamTrack | null
    audio: MediaStreamTrack | null
}

interface Events {
    signal(sdp: string): Promise<void>
    receive(text: string): void
    ready(): void
    failed(): void
}

async function description(pc: RTCPeerConnection, relay: boolean): Promise<string> {
    await pc.setLocalDescription()
    if (pc.iceGatheringState !== 'complete') {
        await new Promise<void>((resolve) => {
            const done = () => {
                clearTimeout(timer)
                pc.onicegatheringstatechange = null
                resolve()
            }
            const timer = setTimeout(done, 5500)
            pc.onicegatheringstatechange = () => {
                if (pc.iceGatheringState === 'complete') done()
            }
        })
    }
    const sdp = pc.localDescription?.sdp
    if (!sdp || (relay && !sdp.includes(' typ relay'))) throw new Error('No relay candidate')
    return sdp
}

// One offer, one answer. Both carry gathered candidates. Track swaps need no renegotiation.
export class Peer {
    readonly remote = new MediaStream()
    private readonly pc: RTCPeerConnection
    private media: Media = { video: null, audio: null }
    private channel?: RTCDataChannel
    private closed = false
    private videoTimer?: number
    private connected = false
    private videoLive = false
    private checkReady() {
        if (this.connected || this.closed || !this.videoLive || this.channel?.readyState !== 'open')
            return
        clearTimeout(this.timeout)
        this.connected = true
        this.events.ready()
    }
    private received = false
    private timeout: number
    private disconnect?: number
    constructor(
        private offerer: boolean,
        private relay: RTCIceServer[] | undefined,
        private events: Events,
    ) {
        const pc = (this.pc = new RTCPeerConnection(
            relay ? { iceServers: relay, iceTransportPolicy: 'relay' } : {},
        ))
        if (offerer) {
            pc.addTransceiver('video', { direction: 'sendrecv' })
            pc.addTransceiver('audio', { direction: 'sendrecv' })
        }
        pc.ontrack = ({ track }) => {
            this.remote.addTrack(track)
            if (track.kind !== 'video') return
            track.onended = this.fail
            track.onmute = () => {
                this.videoLive = false
                this.videoTimer = window.setTimeout(this.fail, 4500)
            }
            track.onunmute = () => {
                clearTimeout(this.videoTimer)
                this.videoLive = true
                this.checkReady()
            }
            if (!track.muted) {
                this.videoLive = true
                this.checkReady()
            }
        }
        pc.onconnectionstatechange = () => {
            clearTimeout(this.disconnect)
            if (pc.connectionState === 'disconnected')
                this.disconnect = window.setTimeout(this.fail, 8000)
            if (pc.connectionState === 'failed') this.fail()
        }
        this.timeout = window.setTimeout(this.fail, 30000)
        if (offerer) this.setup(pc.createDataChannel('chat'))
        else pc.ondatachannel = (e) => this.setup(e.channel)
    }
    private fail = () => {
        if (!this.closed) this.events.failed()
    }
    private setup(channel: RTCDataChannel) {
        this.channel = channel
        channel.onopen = () => this.checkReady()
        channel.onclose = this.fail
        channel.onmessage = (e) => {
            if (!this.closed && typeof e.data === 'string' && e.data.length <= 3000)
                this.events.receive(e.data)
        }
    }
    send(text: string): boolean {
        if (this.channel?.readyState !== 'open' || this.channel.bufferedAmount > 64000) return false
        this.channel.send(text)
        return true
    }
    async setMedia(stream: Media): Promise<void> {
        this.media = stream
        await Promise.all(
            this.pc.getTransceivers().map(async (transceiver) => {
                const kind = transceiver.receiver.track.kind
                if (kind === 'audio' || kind === 'video') {
                    transceiver.direction = 'sendrecv'
                    await transceiver.sender.replaceTrack(stream[kind])
                }
            }),
        )
    }
    async start(media: Media): Promise<void> {
        await this.setMedia(media)
        if (this.offerer) await this.publish()
    }
    private async publish() {
        const sdp = await description(this.pc, !!this.relay)
        if (!this.closed) await this.events.signal(sdp)
    }
    async receive(sdp: string): Promise<void> {
        if (this.received || this.closed || !sdp) return
        this.received = true
        if (
            this.relay &&
            sdp
                .split(/\r?\n/)
                .some((line) => line.startsWith('a=candidate:') && !line.includes(' typ relay '))
        )
            throw new Error('Relay required')
        await this.pc.setRemoteDescription({ type: this.offerer ? 'answer' : 'offer', sdp })
        if (!this.offerer) {
            // Use the offer's transceivers so our outgoing tracks are part of this answer.
            await this.setMedia(this.media)
            await this.publish()
        }
    }
    close(): void {
        this.closed = true
        clearTimeout(this.videoTimer)
        clearTimeout(this.timeout)
        clearTimeout(this.disconnect)
        this.channel?.close()
        this.pc.close()
    }
}

// A second WebRTC endpoint inside this tab. The practice partner never enters the queue.
export function practice(
    events: Omit<Events, 'signal'>,
    question: string,
    media: Media,
): { peer: Peer; close(): void } {
    const bunny = avatar(true)
    const peer = new Peer(true, undefined, { ...events, signal: (sdp) => bot.receive(sdp) })
    const answers = [
        'I’m a practice rabbit. Open my card and ask me to peel a sticker.',
        'Try Next to hop into another practice call.',
        'Ready for a real chat? Leave and choose Let’s hop in.',
    ]
    let i = 0
    const bot: Peer = new Peer(false, undefined, {
        signal: (sdp) => peer.receive(sdp),
        failed: events.failed,
        ready: () => {
            bot.send(JSON.stringify({ kind: 'text', text: question }))
        },
        receive: (wire) => {
            const p = decode(wire)
            if (!p) return
            const reply = (packet: Packet) => bot.send(JSON.stringify(packet))
            if (p.kind === 'ask')
                reply({
                    kind: 'share',
                    index: p.index,
                    text: [
                        'Building tiny synths out of fruit.',
                        'Kyoto in the rain.',
                        'I can juggle three carrots.',
                    ][p.index],
                })
            if (p.kind === 'pick') reply({ kind: 'pick', index: p.index, value: p.index % 2 })
            if (p.kind === 'quiz') reply({ kind: 'guess', value: 1 })
            if (p.kind === 'text') reply({ kind: 'text', text: answers[i++ % answers.length] })
        },
    })
    void bot
        .start({ video: bunny.track, audio: null })
        .then(() => peer.start(media))
        .catch(events.failed)
    return {
        peer,
        close() {
            peer.close()
            bot.close()
            bunny.close()
        },
    }
}
