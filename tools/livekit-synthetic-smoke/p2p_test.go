package main

import (
	"context"
	"net"
	"testing"
	"time"

	"github.com/pion/rtp"
	"github.com/pion/webrtc/v4"
)

// This test proves only direct local WebRTC transport. It deliberately filters
// ICE candidates to loopback/private addresses, uses synthetic RTP payloads, and has no API,
// LiveKit, STUN/TURN, camera, microphone, or real account dependency.
func TestSyntheticLoopbackP2PAudioVideo(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()

	newPeer := func() *webrtc.PeerConnection {
		setting := webrtc.SettingEngine{}
		setting.SetNetworkTypes([]webrtc.NetworkType{webrtc.NetworkTypeUDP4})
		setting.SetIPFilter(func(ip net.IP) bool { return ip.IsLoopback() || ip.IsPrivate() })
		api := webrtc.NewAPI(webrtc.WithSettingEngine(setting))
		peer, err := api.NewPeerConnection(webrtc.Configuration{})
		if err != nil {
			t.Fatal(err)
		}
		return peer
	}

	left, right := newPeer(), newPeer()
	defer func() { _ = left.Close(); _ = right.Close() }()

	received := make(chan string, 8)
	right.OnTrack(func(track *webrtc.TrackRemote, _ *webrtc.RTPReceiver) {
		for {
			packet, _, err := track.ReadRTP()
			if err != nil {
				return
			}
			if len(packet.Payload) > 0 {
				select {
				case received <- track.Kind().String():
				default:
				}
				return
			}
		}
	})

	audio, err := webrtc.NewTrackLocalStaticRTP(webrtc.RTPCodecCapability{
		MimeType: webrtc.MimeTypeOpus, ClockRate: 48000, Channels: 2,
	}, "synthetic-audio", "p2p-test")
	if err != nil {
		t.Fatal(err)
	}
	video, err := webrtc.NewTrackLocalStaticRTP(webrtc.RTPCodecCapability{
		MimeType: webrtc.MimeTypeVP8, ClockRate: 90000,
	}, "synthetic-video", "p2p-test")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = left.AddTrack(audio); err != nil {
		t.Fatal(err)
	}
	if _, err = left.AddTrack(video); err != nil {
		t.Fatal(err)
	}

	offer, err := left.CreateOffer(nil)
	if err != nil {
		t.Fatal(err)
	}
	if err = left.SetLocalDescription(offer); err != nil {
		t.Fatal(err)
	}
	if !waitForGathering(ctx, left) {
		t.Fatal("offer ICE gathering timed out")
	}
	if err = right.SetRemoteDescription(*left.LocalDescription()); err != nil {
		t.Fatal(err)
	}
	answer, err := right.CreateAnswer(nil)
	if err != nil {
		t.Fatal(err)
	}
	if err = right.SetLocalDescription(answer); err != nil {
		t.Fatal(err)
	}
	if !waitForGathering(ctx, right) {
		t.Fatal("answer ICE gathering timed out")
	}
	if err = left.SetRemoteDescription(*right.LocalDescription()); err != nil {
		t.Fatal(err)
	}

	for left.ICEConnectionState() != webrtc.ICEConnectionStateConnected {
		select {
		case <-ctx.Done():
			t.Fatalf("loopback ICE did not connect: %s", left.ICEConnectionState())
		case <-time.After(20 * time.Millisecond):
		}
	}

	_ = audio.WriteRTP(&rtp.Packet{Header: rtp.Header{Version: 2, PayloadType: 111, SequenceNumber: 1, Timestamp: 960, SSRC: 101}, Payload: []byte{0xf8, 0xff, 0xfe}})
	_ = video.WriteRTP(&rtp.Packet{Header: rtp.Header{Version: 2, PayloadType: 96, SequenceNumber: 1, Timestamp: 3000, SSRC: 102}, Payload: []byte{0x00, 0x01, 0x02}})

	kinds := map[string]bool{}
	for len(kinds) < 2 {
		select {
		case kind := <-received:
			kinds[kind] = true
		case <-ctx.Done():
			t.Fatalf("did not receive synthetic audio and video, got %v", kinds)
		}
	}
	if !kinds["audio"] || !kinds["video"] {
		t.Fatalf("unexpected received track kinds: %v", kinds)
	}
}

func waitForGathering(ctx context.Context, peer *webrtc.PeerConnection) bool {
	for peer.ICEGatheringState() != webrtc.ICEGatheringStateComplete {
		select {
		case <-ctx.Done():
			return false
		case <-time.After(10 * time.Millisecond):
		}
	}
	return true
}
