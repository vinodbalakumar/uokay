import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { configuration } from "./config.js";
import { PrismaService } from "./prisma.service.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { ProfileController } from "./profile.controller.js";
import { ProfileService } from "./profile.service.js";
import { FeedController, feedQaEnabled } from "./feed.controller.js";
import { CommunityFeedController, CommunityFeedAdminController } from "./community-feed.controller.js";
import { NearbyPaidPreviewController, NearbyRevealConsentController } from "./nearby-paid-reveal.controller.js";
import { NearbyPaidRevealService } from "./nearby-paid-reveal.service.js";
import { DiscoveryController } from "./discovery.controller.js";
import { DiscoveryService } from "./discovery.service.js";
import { CallsController, MatchesController } from "./calls.controller.js";
import { P2pSignalingController } from "./p2p-signaling.controller.js";
import { CallMediaWebhookController } from "./call-media-webhook.controller.js";
import { CallsService } from "./calls.service.js";
import { SafetyController } from "./safety.controller.js";
import { SafetyService } from "./safety.service.js";
import { FriendsController, ConversationsController } from "./social.controller.js";
import { SocialService } from "./social.service.js";
import { AdminAuthController, AdminController } from "./admin.controller.js";
import { AdminAuthService } from "./admin-auth.service.js";
import { HealthController } from "./health.controller.js";
import { AdminReleaseNotesController, ReleaseNotesController } from "./release-notes.controller.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { AdminAuthGuard } from "./admin-auth.guard.js";
import { RoomsController } from "./rooms.controller.js";
import { RoomsService } from "./rooms.service.js";
import { RoomGamesService } from "./room-games.service.js";
import { RoomChatService } from "./room-chat.service.js";
import { RoomGiftsController, WalletController } from "./wallet.controller.js";
import { CallGiftsController } from "./call-gifts.controller.js";
import { CallGiftsService } from "./call-gifts.service.js";
import { WalletService } from "./wallet.service.js";
import { CelebrityPhotoReadinessController,CelebrityPhotoConsentController } from "./celebrity-photo.controller.js";
import { CelebrityPhotoService } from "./celebrity-photo.service.js";
import { CreatorsController } from "./creators.controller.js";
import { CreatorService } from "./creator.service.js";
import { AccountPrivacyService } from "./account-privacy.service.js";
import { NotificationsController } from "./notifications.controller.js";
import { NotificationsService } from "./notifications.service.js";
import { PublicSupportController } from "./public-support.controller.js";
import { PublicSupportService } from "./public-support.service.js";
import { MasterDataController } from "./master-data.controller.js";
import { MasterDataService } from "./master-data.service.js";
import { OnboardingController } from "./onboarding.controller.js";
import { OnboardingService } from "./onboarding.service.js";
import { SpinSponsoredController } from "./spin-sponsored.controller.js";
import { SpinController } from "./spin.controller.js";
import { SpinService } from "./spin.service.js";
import { SpinQaVideoService } from "./spin-qa-video.service.js";
import { SpinAdminController } from "./spin-admin.controller.js";
import { QaAdAnalyticsController } from "./qa-ad-analytics.controller.js";
import { MatrimonyController } from "./matrimony.controller.js";
import { MatrimonyService } from "./matrimony.service.js";
import { MatrimonyAdminController } from "./matrimony-admin.controller.js";
import { MatrimonyEnabledGuard } from "./matrimony-enabled.guard.js";
import { IpGeolocationService } from "./ip-geolocation.service.js";
import { FavouritesController } from "./favourites.controller.js";
import { FavouritesService } from "./favourites.service.js";
import { QaOtpAdminController } from "./qa-otp-admin.controller.js";
import { QaOtpAdminService } from "./qa-otp-admin.service.js";
import { AdminPasswordService } from "./admin-password.service.js";
import { StorePurchaseController } from "./store-purchase.controller.js";
import { StorePurchaseService } from "./store-purchase.service.js";
import { STORE_PURCHASE_VERIFIER, UnavailableStorePurchaseVerifier } from "./store-purchase-verifier.js";
import { NativePushController } from "./native-push.controller.js";
import { NATIVE_PUSH_PROVIDER, NativePushDispatcher, NativePushService } from "./native-push.service.js";
import { DirectNativePushProvider } from "./native-push.providers.js";
import { QaNativePushController } from "./qa-native-push.controller.js";
import { QaNativePushService } from "./qa-native-push.service.js";
import { CallRecordingConsentController, CallRecordingReadinessController } from "./call-recording-consent.controller.js";
import { AdminCallListenAuditController, ParticipantCallListenAuditController } from "./call-listen-audit.controller.js";
import { CallListenAuditService } from "./call-listen-audit.service.js";
import { CallRecordingConsentService } from "./call-recording-consent.service.js";

@Module({
  imports: [JwtModule.register({ secret: configuration.accessSecret })],
  controllers: [
    AuthController,
    ProfileController,
    DiscoveryController,
    NearbyPaidPreviewController,
    NearbyRevealConsentController,
    ...(feedQaEnabled() ? [FeedController] : []),
    CommunityFeedController,
    CommunityFeedAdminController,
    MatchesController,
    CallsController,
    P2pSignalingController,
    CallMediaWebhookController,
    SafetyController,
    FavouritesController,
    FriendsController,
    ConversationsController,
    RoomsController,
    WalletController,
    RoomGiftsController,
    CallGiftsController,
    StorePurchaseController,
    CreatorsController,
    CelebrityPhotoReadinessController,
    CelebrityPhotoConsentController,
    NotificationsController,
    PublicSupportController,
    MasterDataController,
    OnboardingController,
    SpinController,
    SpinSponsoredController,
    SpinAdminController,
    QaAdAnalyticsController,
    MatrimonyController,
    MatrimonyAdminController,
    AdminAuthController,
    AdminController,
    HealthController,
    ReleaseNotesController,
    AdminReleaseNotesController,
    QaOtpAdminController,
    NativePushController,
    QaNativePushController,
    CallRecordingConsentController,
    CallRecordingReadinessController,
    AdminCallListenAuditController,
    ParticipantCallListenAuditController,
  ],
  providers: [
    PrismaService,
    AuthService,
    ProfileService,
    DiscoveryService,
    NearbyPaidRevealService,
    CallsService,
    SafetyService,
    FavouritesService,
    SocialService,
    RoomsService,
    RoomGamesService,
    RoomChatService,
    WalletService,
    CallGiftsService,
    StorePurchaseService,
    { provide: STORE_PURCHASE_VERIFIER, useClass: UnavailableStorePurchaseVerifier },
    CreatorService,
    CelebrityPhotoService,
    AccountPrivacyService,
    NotificationsService,
    PublicSupportService,
    MasterDataService,
    OnboardingService,
    SpinService,
    SpinQaVideoService,
    MatrimonyService,
    MatrimonyEnabledGuard,
    IpGeolocationService,
    AdminAuthService,
    QaOtpAdminService,
    AdminPasswordService,
    { provide: "NATIVE_PUSH_TOKEN_ENCRYPTION_KEY", useValue: configuration.nativePushTokenEncryptionKey },
    {
      provide: NATIVE_PUSH_PROVIDER,
      useFactory: () => {
        if (!configuration.nativePushDeliveryEnabled) return undefined;
        const adapterConfig = {
          ...(configuration.nativePushFcmProjectId && configuration.nativePushFcmClientEmail && configuration.nativePushFcmPrivateKey
            ? { fcm: { projectId: configuration.nativePushFcmProjectId, clientEmail: configuration.nativePushFcmClientEmail, privateKey: configuration.nativePushFcmPrivateKey } }
            : {}),
          ...(configuration.nativePushApnsTeamId && configuration.nativePushApnsKeyId && configuration.nativePushApnsTopic && configuration.nativePushApnsPrivateKey
            ? { apns: { teamId: configuration.nativePushApnsTeamId, keyId: configuration.nativePushApnsKeyId, topic: configuration.nativePushApnsTopic, privateKey: configuration.nativePushApnsPrivateKey } }
            : {}),
        };
        const provider = new DirectNativePushProvider(adapterConfig);
        return provider.supports("FCM", "DEVELOPMENT") || provider.supports("APNS", "DEVELOPMENT") ? provider : undefined;
      },
    },
    {
      provide: "QA_NATIVE_PUSH_PROVIDER",
      useFactory: () => {
        if (!configuration.qaNativePushEnabled || configuration.nodeEnv !== "development" || configuration.nativePushFcmProjectId !== "uokay-qa" ||
          !configuration.nativePushFcmClientEmail || !configuration.nativePushFcmPrivateKey) return undefined;
        const provider = new DirectNativePushProvider({ fcm: {
          projectId: configuration.nativePushFcmProjectId,
          clientEmail: configuration.nativePushFcmClientEmail,
          privateKey: configuration.nativePushFcmPrivateKey,
        } });
        return provider.supports("FCM", "DEVELOPMENT") ? provider : undefined;
      },
    },
    {
      provide: "QA_NATIVE_PUSH_SETTINGS",
      useValue: {
        nodeEnv: configuration.nodeEnv,
        enabled: configuration.qaNativePushEnabled,
        ownerAdminId: configuration.qaNativePushOwnerAdminId,
        targetUserId: configuration.qaNativePushTargetUserId,
        targetInstallationId: configuration.qaNativePushTargetInstallationId,
        fcmProjectId: configuration.nativePushFcmProjectId,
      },
    },
    NativePushService,
    NativePushDispatcher,
    QaNativePushService,
    CallRecordingConsentService,
    CallListenAuditService,
    UserAuthGuard,
    AdminAuthGuard,
  ],
})
export class AppModule {}
