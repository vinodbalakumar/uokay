package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	lksdk "github.com/livekit/server-sdk-go/v2"
	"github.com/pion/rtp"
	"github.com/pion/webrtc/v4"
	webrtcmedia "github.com/pion/webrtc/v4/pkg/media"
)

const vp8KeyFrame = "\x10\x02\x00\x9d\x01\x2a\x08\x00\x08\x00\x00\x47\x08\x85\x85\x88\x85\x84\x88\x02\x02\x00\x0c\x0d\x60\x00\xfe\xff\xab\x50\x80"

type sampleProvider struct {
	payload  []byte
	duration time.Duration
}

func (*sampleProvider) OnBind() error   { return nil }
func (*sampleProvider) OnUnbind() error { return nil }
func (*sampleProvider) Close() error    { return nil }
func (p *sampleProvider) NextSample(context.Context) (webrtcmedia.Sample, error) {
	return webrtcmedia.Sample{Data: append([]byte(nil), p.payload...), Duration: p.duration}, nil
}

type frameCounts struct {
	mu sync.Mutex
	n  map[string]int64
}

func (c *frameCounts) add(name string, pkt *rtp.Packet) {
	if len(pkt.Payload) == 0 {
		return
	}
	c.mu.Lock()
	c.n[name]++
	c.mu.Unlock()
}

func (c *frameCounts) snapshot(name string) int64 {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.n[name]
}

func callback(c *frameCounts) *lksdk.RoomCallback {
	return &lksdk.RoomCallback{ParticipantCallback: lksdk.ParticipantCallback{
		OnTrackSubscribed: func(track *webrtc.TrackRemote, pub *lksdk.RemoteTrackPublication, _ *lksdk.RemoteParticipant) {
			go func() {
				for {
					pkt, _, err := track.ReadRTP()
					if err != nil {
						return
					}
					c.add(pub.Name(), pkt)
				}
			}()
		},
	}}
}

func publishVideo(room *lksdk.Room, name string) error {
	track, err := lksdk.NewLocalTrack(webrtc.RTPCodecCapability{MimeType: webrtc.MimeTypeVP8, ClockRate: 90000})
	if err != nil {
		return err
	}
	provider := &sampleProvider{payload: []byte(vp8KeyFrame), duration: 100 * time.Millisecond}
	track.OnBind(func() {
		if e := track.StartWrite(provider, func() {}); e != nil {
			fmt.Println("video_sample_start_failed=true")
		}
	})
	_, err = room.LocalParticipant.PublishTrack(track, &lksdk.TrackPublicationOptions{Name: name})
	return err
}

func publishAudio(room *lksdk.Room, name string) (*lksdk.LocalTrack, error) {
	track, err := lksdk.NewLocalTrack(webrtc.RTPCodecCapability{MimeType: webrtc.MimeTypeOpus, ClockRate: 48000, Channels: 2})
	if err != nil {
		return nil, err
	}
	if _, err = room.LocalParticipant.PublishTrack(track, &lksdk.TrackPublicationOptions{Name: name}); err != nil {
		_ = track.Close()
		return nil, err
	}
	go func() {
		// Valid 20 ms Opus silence packet; generated locally, no microphone input.
		sequence, timestamp := uint16(0), uint32(0)
		for {
			packet := &rtp.Packet{Header: rtp.Header{Version: 2, SequenceNumber: sequence, Timestamp: timestamp}, Payload: []byte{0xf8, 0xff, 0xfe}}
			if track.WriteRTP(packet, nil) != nil {
				return
			}
			sequence++
			timestamp += 960
			time.Sleep(20 * time.Millisecond)
		}
	}()
	return track, nil
}

func waitFor(c *frameCounts, name string, timeout time.Duration) error {
	until := time.Now().Add(timeout)
	for time.Now().Before(until) {
		if c.snapshot(name) >= 3 {
			return nil
		}
		time.Sleep(50 * time.Millisecond)
	}
	return fmt.Errorf("no subscribed payload frames for %s", name)
}

func main() {
	key, secret := os.Getenv("LIVEKIT_API_KEY"), os.Getenv("LIVEKIT_API_SECRET")
	if key == "" || secret == "" {
		panic("synthetic LiveKit credentials are missing")
	}
	url := "http://127.0.0.1:7880"
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	service := lksdk.NewRoomServiceClient(url, key, secret)
	roomName := fmt.Sprintf("synthetic-%d", time.Now().UnixNano())
	if room, err := lksdk.ConnectToRoom(url, lksdk.ConnectInfo{APIKey: key, APISecret: secret, RoomName: roomName, ParticipantIdentity: "gate-check"}, nil); err == nil {
		room.Disconnect()
		panic("room auto-create gate unexpectedly allowed join")
	}
	if _, err := service.CreateRoom(ctx, &livekit.CreateRoomRequest{Name: roomName, EmptyTimeout: 15}); err != nil {
		panic("explicit room creation failed")
	}
	defer func() { _, _ = service.DeleteRoom(context.Background(), &livekit.DeleteRoomRequest{Room: roomName}) }()
	expired, err := auth.NewAccessToken(key, secret).SetIdentity("expired-check").SetValidFor(time.Second).SetVideoGrant(&auth.VideoGrant{RoomJoin: true, Room: roomName}).ToJWT()
	if err != nil {
		panic("expired token setup failed")
	}
	// Make the signed test token unambiguously expired to avoid clock/leeway races.
	parsed, _, err := new(jwt.Parser).ParseUnverified(expired, jwt.MapClaims{})
	if err != nil {
		panic("expired token parse failed")
	}
	claims := parsed.Claims.(jwt.MapClaims)
	claims["exp"] = time.Now().Add(-time.Minute).Unix()
	claims["nbf"] = time.Now().Add(-time.Hour).Unix()
	claims["iat"] = time.Now().Add(-time.Hour).Unix()
	expired, err = jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte(secret))
	if err != nil {
		panic("expired token signature failed")
	}
	expiredDisconnected := make(chan struct{})
	expiredRoom, expiredErr := lksdk.ConnectToRoomWithToken(url, expired, &lksdk.RoomCallback{OnDisconnected: func() { close(expiredDisconnected) }})
	if expiredErr == nil {
		select {
		case <-expiredDisconnected:
			// The SDK returns the Room before the asynchronous server decision.
		case <-time.After(2 * time.Second):
			expiredRoom.Disconnect()
			panic("expired token remained connected")
		}
	}
	ca, cb := &frameCounts{n: map[string]int64{}}, &frameCounts{n: map[string]int64{}}
	a, err := lksdk.ConnectToRoom(url, lksdk.ConnectInfo{APIKey: key, APISecret: secret, RoomName: roomName, ParticipantIdentity: "synthetic-a"}, callback(ca))
	if err != nil {
		panic("first participant connection failed")
	}
	defer a.Disconnect()
	b, err := lksdk.ConnectToRoom(url, lksdk.ConnectInfo{APIKey: key, APISecret: secret, RoomName: roomName, ParticipantIdentity: "synthetic-b"}, callback(cb))
	if err != nil {
		panic("second participant connection failed")
	}
	defer b.Disconnect()
	aa, err := publishAudio(a, "a-audio")
	if err != nil {
		panic("first synthetic audio publish failed")
	}
	defer aa.Close()
	if err = publishVideo(a, "a-video"); err != nil {
		panic("first synthetic video publish failed")
	}
	ba, err := publishAudio(b, "b-audio")
	if err != nil {
		panic("second synthetic audio publish failed")
	}
	defer ba.Close()
	if err = publishVideo(b, "b-video"); err != nil {
		panic("second synthetic video publish failed")
	}
	checks := []struct {
		c    *frameCounts
		name string
	}{{ca, "b-audio"}, {ca, "b-video"}, {cb, "a-audio"}, {cb, "a-video"}}
	for _, check := range checks {
		if err := waitFor(check.c, check.name, 12*time.Second); err != nil {
			panic(err)
		}
	}
	counts := []int64{ca.snapshot("b-audio"), ca.snapshot("b-video"), cb.snapshot("a-audio"), cb.snapshot("a-video")}
	a.Disconnect()
	b.Disconnect()
	_ = aa.Close()
	_ = ba.Close()
	if _, err := service.DeleteRoom(ctx, &livekit.DeleteRoomRequest{Room: roomName}); err != nil {
		panic("room cleanup failed")
	}
	rooms, err := service.ListRooms(ctx, &livekit.ListRoomsRequest{Names: []string{roomName}})
	if err != nil {
		panic("post-hangup room check failed")
	}
	if len(rooms.Rooms) != 0 {
		panic(errors.New("room remained after cleanup"))
	}
	fmt.Printf("two_participants=2 audio_rtp_frames_a_to_b=%d video_rtp_frames_a_to_b=%d audio_rtp_frames_b_to_a=%d video_rtp_frames_b_to_a=%d room_gate=PASS token_expiry=PASS hangup_cleanup=PASS\n", counts[2], counts[3], counts[0], counts[1])
}
