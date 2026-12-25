#import <React/RCTBridgeModule.h>
#import <livekit-react-native-webrtc/LKRNWebRTCModule.h>
#import <livekit-react-native-webrtc/LKRNWebRTCModule+RTCPeerConnection.h>
#import <LiveKitWebRTC/RTCVideoRenderer.h>
#import <LiveKitWebRTC/RTCVideoTrack.h>
#import <LiveKitWebRTC/RTCI420Buffer.h>
#import <LiveKitWebRTC/RTCVideoFrameBuffer.h>
#import <UIKit/UIKit.h>
#import <QuartzCore/QuartzCore.h>
@import Vision;

// No camera opened by this module. Images exist only transiently on the detector queue.
static BOOL UOkayDetectFace(LKRTCVideoFrame *frame) {
    id<LKRTCI420Buffer> yuv = [frame.buffer toI420];
    if (!yuv) return NO;
    int sw = yuv.width, sh = yuv.height, rotation = (int)frame.rotation;
    int dw = rotation % 180 == 0 ? sw : sh, dh = rotation % 180 == 0 ? sh : sw;
    if (dw < 80 || dh < 80) return NO;
    double scale = MIN(1.0, 256.0 / MAX(dw, dh));
    int width = (int)(dw * scale), height = (int)(dh * scale);
    if (width < 64 || height < 64) return NO;
    NSMutableData *luminance = [NSMutableData dataWithLength:(NSUInteger)width * height];
    uint8_t *output = luminance.mutableBytes;
    const uint8_t *input = yuv.dataY;
    if (!input || !output) return NO;
    for (int row = 0; row < height; row++) {
        int dy = row * dh / height;
        for (int column = 0; column < width; column++) {
            int dx = column * dw / width, sx = dx, sy = dy;
            if (rotation == 90) { sx = dy; sy = sh - 1 - dx; }
            else if (rotation == 180) { sx = sw - 1 - dx; sy = sh - 1 - dy; }
            else if (rotation == 270) { sx = sw - 1 - dy; sy = dx; }
            output[row * width + column] = input[sy * yuv.strideY + sx];
        }
    }
    CGDataProviderRef provider = CGDataProviderCreateWithCFData((__bridge CFDataRef)luminance);
    CGColorSpaceRef colors = CGColorSpaceCreateDeviceGray();
    CGImageRef image = CGImageCreate(width, height, 8, 8, width, colors, kCGImageAlphaNone, provider, NULL, NO, kCGRenderingIntentDefault);
    CGColorSpaceRelease(colors);
    CGDataProviderRelease(provider);
    if (!image) return NO;
    VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithCGImage:image options:@{}];
    VNDetectFaceRectanglesRequest *request = [[VNDetectFaceRectanglesRequest alloc] init];
    NSError *error;
    BOOL success = [handler performRequests:@[request] error:&error];
    CGImageRelease(image);
    if (!success) return NO;
    for (VNFaceObservation *face in request.results) {
        CGRect rect = face.boundingBox;
        if (face.confidence >= 0.5 && rect.size.width >= 0.12 && rect.size.height >= 0.12 &&
            CGRectGetMinX(rect) > 0.01 && CGRectGetMinY(rect) > 0.01 &&
            CGRectGetMaxX(rect) < 0.99 && CGRectGetMaxY(rect) < 0.99) return YES;
    }
    return NO;
}

@interface UOkayFaceSink : NSObject<LKRTCVideoRenderer>
@property(nonatomic) BOOL closed, pending, face;
@property(nonatomic) CFTimeInterval lastAttempt, sampleAt;
@property(nonatomic, strong) dispatch_queue_t detectorQueue;
- (void)close;
- (id)sample;
@end

@implementation UOkayFaceSink
- (instancetype)init {
    if ((self = [super init])) {
        _sampleAt = -1; _lastAttempt = -1;
        _detectorQueue = dispatch_queue_create("com.uokay.face-presence.detect", DISPATCH_QUEUE_SERIAL);
    }
    return self;
}
- (void)setSize:(CGSize)size {}
- (void)renderFrame:(LKRTCVideoFrame *)frame {
    CFTimeInterval capturedAt = CACurrentMediaTime();
    @synchronized (self) {
        if (_closed || _pending || !frame || capturedAt - _lastAttempt < 0.333) return;
        _pending = YES; _lastAttempt = capturedAt;
    }
    dispatch_async(_detectorQueue, ^{
        @autoreleasepool {
            BOOL found = NO;
            @try { found = UOkayDetectFace(frame); }
            @catch (NSException *exception) { found = NO; }
            @synchronized (self) {
                if (!self.closed) { self.face = found; self.sampleAt = capturedAt; }
                self.pending = NO;
            }
        }
    });
}
- (void)close {
    @synchronized (self) { _closed = YES; _face = NO; _sampleAt = -1; }
}
- (id)sample {
    @synchronized (self) {
        if (_closed || _sampleAt < 0) return NSNull.null;
        return @{@"facePresent": @(_face), @"ageMs": @((CACurrentMediaTime() - _sampleAt) * 1000.0)};
    }
}
@end

@interface UOkayFacePair : NSObject
@property(nonatomic, copy) NSString *generation;
@property(nonatomic, strong) LKRTCVideoTrack *localTrack, *remoteTrack;
@property(nonatomic, strong) UOkayFaceSink *local, *remote;
- (void)close;
- (void)invalidate;
@end
@implementation UOkayFacePair
- (void)invalidate { [_local close]; [_remote close]; }
- (void)close {
    [self invalidate];
    [_localTrack removeRenderer:_local];
    [_remoteTrack removeRenderer:_remote];
}
@end

@interface UOkayFacePresence : NSObject<RCTBridgeModule>
@property(nonatomic, weak) RCTModuleRegistry *moduleRegistry;
@property(nonatomic, strong) UOkayFacePair *current;
@property(nonatomic, weak) LKRNWebRTCModule *webRtc;
@property(nonatomic) BOOL foreground;
@end

@implementation UOkayFacePresence
@synthesize moduleRegistry = _moduleRegistry;
RCT_EXPORT_MODULE(UOkayFacePresence);
+ (BOOL)requiresMainQueueSetup { return YES; }
- (instancetype)init {
    if ((self = [super init])) {
        _foreground = UIApplication.sharedApplication.applicationState == UIApplicationStateActive;
        [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(suspend) name:UIApplicationWillResignActiveNotification object:nil];
        [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(resume) name:UIApplicationDidBecomeActiveNotification object:nil];
    }
    return self;
}
- (void)resume { @synchronized (self) { _foreground = YES; } }
- (void)suspend {
    @synchronized (self) { _foreground = NO; [_current invalidate]; }
    LKRNWebRTCModule *webRtc = _webRtc;
    if (!webRtc || !webRtc.workerQueue) return;
    dispatch_async(webRtc.workerQueue, ^{
        @synchronized (self) { [self.current close]; self.current = nil; }
    });
}
RCT_EXPORT_METHOD(observe:(NSString *)generation localId:(NSString *)localId remoteId:(NSString *)remoteId
                  remotePcId:(nonnull NSNumber *)remotePcId resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
    @synchronized (self) { if (!_foreground || generation.length == 0 || remotePcId.integerValue < 0) { resolve(@NO); return; } }
    LKRNWebRTCModule *webRtc = [self.moduleRegistry moduleForClass:LKRNWebRTCModule.class];
    if (!webRtc || ![webRtc isKindOfClass:LKRNWebRTCModule.class] || !webRtc.workerQueue) { resolve(@NO); return; }
    self.webRtc = webRtc;
    dispatch_async(webRtc.workerQueue, ^{
        @synchronized (self) {
            if (!self.foreground) { resolve(@NO); return; }
            LKRTCMediaStreamTrack *local = webRtc.localTracks[localId];
            LKRTCMediaStreamTrack *remote = webRtc.peerConnections[remotePcId].remoteTracks[remoteId];
            if (![local isKindOfClass:LKRTCVideoTrack.class] || ![remote isKindOfClass:LKRTCVideoTrack.class] || local == remote) {
                resolve(@NO); return;
            }
            [self.current close];
            UOkayFacePair *pair = [UOkayFacePair new];
            pair.generation = generation; pair.localTrack = (LKRTCVideoTrack *)local; pair.remoteTrack = (LKRTCVideoTrack *)remote;
            pair.local = [UOkayFaceSink new]; pair.remote = [UOkayFaceSink new];
            self.current = pair;
            [pair.localTrack addRenderer:pair.local];
            [pair.remoteTrack addRenderer:pair.remote];
            resolve(@YES);
        }
    });
}
RCT_EXPORT_METHOD(samples:(NSString *)generation resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
    @synchronized (self) {
        if (!_foreground || ![_current.generation isEqualToString:generation]) { resolve(NSNull.null); return; }
        resolve(@{@"local": [_current.local sample], @"remote": [_current.remote sample]});
    }
}
RCT_EXPORT_METHOD(stop:(NSString *)generation resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
    LKRNWebRTCModule *webRtc = _webRtc;
    if (!webRtc || !webRtc.workerQueue) { resolve(NSNull.null); return; }
    dispatch_async(webRtc.workerQueue, ^{
        @synchronized (self) {
            if ([self.current.generation isEqualToString:generation]) {
                [self.current close]; self.current = nil;
            }
            resolve(NSNull.null);
        }
    });
}
- (void)invalidate { [self suspend]; [NSNotificationCenter.defaultCenter removeObserver:self]; }
- (void)dealloc { [NSNotificationCenter.defaultCenter removeObserver:self]; }
@end
