CREATE TYPE "UserGender" AS ENUM ('MALE', 'FEMALE', 'OTHER');
CREATE TYPE "DiscoveryPreference" AS ENUM ('WOMEN', 'MEN', 'EVERYONE');
CREATE TYPE "AvatarGenderCategory" AS ENUM ('MALE', 'FEMALE', 'NEUTRAL');

ALTER TABLE "users"
  ADD COLUMN "gender" "UserGender",
  ADD COLUMN "discoveryPreference" "DiscoveryPreference",
  ADD COLUMN "onboardingStep" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "audioCallsEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "videoCallsEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "defaultAvatarId" VARCHAR(80);

-- Preserve profile data and mark existing accounts complete only if they meet
-- the new required-data criteria. Existing accounts without gender resume at
-- the first missing step while retaining languages, interests and call flags.
UPDATE "users" SET
  "onboardingCompleted" = (
    "gender" IS NOT NULL AND "discoveryPreference" IS NOT NULL
    AND cardinality("languages") >= 1 AND cardinality("interests") >= 3
    AND "fullName" IS NOT NULL AND length(trim("fullName")) > 0
    AND length(trim("nickname")) >= 2 AND "bio" IS NOT NULL AND length(trim("bio")) > 0
  ),
  "onboardingStep" = CASE WHEN (
    "gender" IS NOT NULL AND "discoveryPreference" IS NOT NULL
    AND cardinality("languages") >= 1 AND cardinality("interests") >= 3
    AND "fullName" IS NOT NULL AND length(trim("fullName")) > 0
    AND length(trim("nickname")) >= 2 AND "bio" IS NOT NULL AND length(trim("bio")) > 0
  ) THEN 7 ELSE 1 END;
UPDATE "users" SET
  "audioCallsEnabled" = COALESCE("callAvailability" = 'AUDIO', false),
  "videoCallsEnabled" = COALESCE("callAvailability" = 'VIDEO', false);

CREATE TABLE "language_master" (
  "id" VARCHAR(80) NOT NULL,
  "code" VARCHAR(32) NOT NULL,
  "englishName" VARCHAR(100) NOT NULL,
  "nativeName" VARCHAR(160) NOT NULL,
  "regionCode" VARCHAR(16),
  "textDirection" VARCHAR(3) NOT NULL DEFAULT 'LTR',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isPopular" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "language_master_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "language_master_code_key" ON "language_master"("code");
CREATE INDEX "language_master_isActive_sortOrder_idx" ON "language_master"("isActive", "sortOrder");

CREATE TABLE "language_aliases" (
  "languageId" VARCHAR(80) NOT NULL,
  "alias" VARCHAR(120) NOT NULL,
  CONSTRAINT "language_aliases_pkey" PRIMARY KEY ("languageId", "alias"),
  CONSTRAINT "language_aliases_languageId_fkey" FOREIGN KEY ("languageId") REFERENCES "language_master"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "language_aliases_alias_idx" ON "language_aliases"("alias");

CREATE TABLE "interest_categories" (
  "id" VARCHAR(80) NOT NULL,
  "code" VARCHAR(80) NOT NULL,
  "displayName" VARCHAR(120) NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "interest_categories_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "interest_categories_code_key" ON "interest_categories"("code");
CREATE INDEX "interest_categories_isActive_sortOrder_idx" ON "interest_categories"("isActive", "sortOrder");

CREATE TABLE "interest_master" (
  "id" VARCHAR(100) NOT NULL,
  "categoryId" VARCHAR(80) NOT NULL,
  "code" VARCHAR(100) NOT NULL,
  "displayName" VARCHAR(120) NOT NULL,
  "iconKey" VARCHAR(80),
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "interest_master_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "interest_master_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "interest_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "interest_master_code_key" ON "interest_master"("code");
CREATE INDEX "interest_master_categoryId_isActive_sortOrder_idx" ON "interest_master"("categoryId", "isActive", "sortOrder");

CREATE TABLE "avatar_master" (
  "id" VARCHAR(80) NOT NULL,
  "avatarCode" VARCHAR(80) NOT NULL,
  "genderCategory" "AvatarGenderCategory" NOT NULL,
  "assetKey" VARCHAR(255) NOT NULL,
  "displayName" VARCHAR(120) NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "avatar_master_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "avatar_master_avatarCode_key" ON "avatar_master"("avatarCode");
CREATE INDEX "avatar_master_genderCategory_isActive_sortOrder_idx" ON "avatar_master"("genderCategory", "isActive", "sortOrder");
ALTER TABLE "users" ADD CONSTRAINT "users_defaultAvatarId_fkey" FOREIGN KEY ("defaultAvatarId") REFERENCES "avatar_master"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "users_gender_discoveryPreference_status_idx" ON "users"("gender", "discoveryPreference", "status");
CREATE INDEX "users_defaultAvatarId_idx" ON "users"("defaultAvatarId");

-- Stable, idempotent backend catalogues. Avatar rows intentionally remain empty
-- until original, approved, licensed assets are supplied.
INSERT INTO "language_master" ("id", "code", "englishName", "nativeName", "regionCode", "textDirection", "sortOrder", "isPopular") VALUES
('as','as','Assamese','অসমীয়া','IN','LTR',10,true),('bn','bn','Bengali','বাংলা','IN','LTR',20,true),('brx','brx','Bodo','बड़ो','IN','LTR',30,false),('doi','doi','Dogri','डोगरी','IN','LTR',40,false),('gu','gu','Gujarati','ગુજરાતી','IN','LTR',50,true),('hi','hi','Hindi','हिन्दी','IN','LTR',60,true),('kn','kn','Kannada','ಕನ್ನಡ','IN','LTR',70,true),('ks','ks','Kashmiri','कॉशुर','IN','RTL',80,false),('kok','kok','Konkani','कोंकणी','IN','LTR',90,false),('mai','mai','Maithili','मैथिली','IN','LTR',100,false),('ml','ml','Malayalam','മലയാളം','IN','LTR',110,true),('mni','mni','Manipuri / Meitei','মৈতৈলোন্','IN','LTR',120,false),('mr','mr','Marathi','मराठी','IN','LTR',130,true),('ne','ne','Nepali','नेपाली','IN','LTR',140,false),('or','or','Odia','ଓଡ଼ିଆ','IN','LTR',150,false),('pa','pa','Punjabi','ਪੰਜਾਬੀ','IN','LTR',160,true),('sa','sa','Sanskrit','संस्कृतम्','IN','LTR',170,false),('sat','sat','Santali','ᱥᱟᱱᱛᱟᱲᱤ','IN','LTR',180,false),('sd','sd','Sindhi','سنڌي','IN','RTL',190,false),('ta','ta','Tamil','தமிழ்','IN','LTR',200,true),('te','te','Telugu','తెలుగు','IN','LTR',210,true),('ur','ur','Urdu','اردو','IN','RTL',220,false),
('bho','bho','Bhojpuri','भोजपुरी','IN','LTR',230,false),('tcy','tcy','Tulu','ತುಳು','IN','LTR',240,false),('raj','raj','Rajasthani','राजस्थानी','IN','LTR',250,false),('bgc','bgc','Haryanvi','हरियाणवी','IN','LTR',260,false),('mwr','mwr','Marwari','मारवाड़ी','IN','LTR',270,false),('gbm','gbm','Garhwali','गढ़वाली','IN','LTR',280,false),('kfy','kfy','Kumaoni','कुमाऊँनी','IN','LTR',290,false),('lus','lus','Mizo','Mizo ṭawng','IN','LTR',300,false),('kha','kha','Khasi','Ka Khasi','IN','LTR',310,false),('grt','grt','Garo','A·chik','IN','LTR',320,false),('kfa','kfa','Kodava','ಕೊಡವ','IN','LTR',330,false),
('fil','fil','Filipino','Filipino','PH','LTR',340,true),('tl','tl','Tagalog','Wikang Tagalog','PH','LTR',350,false),('ceb','ceb','Cebuano','Sinugboanong Binisaya','PH','LTR',360,false),('ilo','ilo','Ilocano','Pagsasao nga Ilokano','PH','LTR',370,false),('hil','hil','Hiligaynon','Hiligaynon','PH','LTR',380,false),('war','war','Waray','Winaray','PH','LTR',390,false),('pam','pam','Kapampangan','Amánung Kapampángan','PH','LTR',400,false),('pag','pag','Pangasinan','Salitan Pangasinan','PH','LTR',410,false),('bcl','bcl','Bikol','Bikol','PH','LTR',420,false),('tsg','tsg','Tausug','Bahasa Sūg','PH','LTR',430,false),('mrw','mrw','Maranao','Mëranaw','PH','LTR',440,false),('mdh','mdh','Maguindanaon','Maguindanaon','PH','LTR',450,false),('cbk','cbk','Chavacano','Chavacano','PH','LTR',460,false),
('en','en','English','English',NULL,'LTR',470,true),('es','es','Spanish','Español',NULL,'LTR',480,true),('fr','fr','French','Français',NULL,'LTR',490,false),('de','de','German','Deutsch',NULL,'LTR',500,false),('pt','pt','Portuguese','Português',NULL,'LTR',510,false),('it','it','Italian','Italiano',NULL,'LTR',520,false),('ar','ar','Arabic','العربية',NULL,'RTL',530,true),('zh','zh','Mandarin Chinese','普通话',NULL,'LTR',540,false),('yue','yue','Cantonese','粵語',NULL,'LTR',550,false),('ja','ja','Japanese','日本語',NULL,'LTR',560,false),('ko','ko','Korean','한국어',NULL,'LTR',570,false),('ru','ru','Russian','Русский',NULL,'LTR',580,false),('tr','tr','Turkish','Türkçe',NULL,'LTR',590,false),('th','th','Thai','ไทย',NULL,'LTR',600,false),('vi','vi','Vietnamese','Tiếng Việt',NULL,'LTR',610,false),('id','id','Indonesian','Bahasa Indonesia',NULL,'LTR',620,false),('ms','ms','Malay','Bahasa Melayu',NULL,'LTR',630,false),('my','my','Burmese','မြန်မာဘာသာ',NULL,'LTR',640,false),('fa','fa','Persian','فارسی',NULL,'RTL',650,false),('he','he','Hebrew','עברית',NULL,'RTL',660,false),('nl','nl','Dutch','Nederlands',NULL,'LTR',670,false),('el','el','Greek','Ελληνικά',NULL,'LTR',680,false),('pl','pl','Polish','Polski',NULL,'LTR',690,false),('uk','uk','Ukrainian','Українська',NULL,'LTR',700,false),('sw','sw','Swahili','Kiswahili',NULL,'LTR',710,false)
ON CONFLICT ("id") DO UPDATE SET "englishName"=EXCLUDED."englishName", "nativeName"=EXCLUDED."nativeName", "regionCode"=EXCLUDED."regionCode", "textDirection"=EXCLUDED."textDirection", "sortOrder"=EXCLUDED."sortOrder", "isPopular"=EXCLUDED."isPopular", "isActive"=true, "updatedAt"=CURRENT_TIMESTAMP;

INSERT INTO "language_aliases" ("languageId", "alias") VALUES
('en','English language'),('hi','Hindi language'),('bn','Bangla'),('bn','Bangla language'),('mni','Meitei'),('mni','Manipuri'),('or','Odia language'),('or','Oriya'),('fil','Pilipino'),('tl','Filipino / Tagalog'),('zh','Chinese'),('zh','Mandarin'),('yue','Cantonese Chinese'),('fa','Farsi'),('my','Burmese language'),('sw','Kiswahili'),('ks','Kashmiri language'),('ur','Urdu language')
ON CONFLICT ("languageId", "alias") DO NOTHING;

INSERT INTO "interest_categories" ("id", "code", "displayName", "sortOrder") VALUES
('music-entertainment','music-entertainment','Music and entertainment',10),('movies-tv','movies-tv','Movies and television',20),('travel-adventure','travel-adventure','Travel and adventure',30),('food-cooking','food-cooking','Food and cooking',40),('fitness-wellness','fitness-wellness','Fitness and wellness',50),('reading-literature','reading-literature','Reading and literature',60),('gaming','gaming','Gaming',70),('sports','sports','Sports',80),('art-design','art-design','Art and design',90),('technology','technology','Technology',100),('fashion','fashion','Fashion',110),('pets','pets','Pets',120),('photography','photography','Photography',130),('career-business','career-business','Career and business',140),('education','education','Education',150),('culture','culture','Culture',160),('meditation','meditation','Meditation',170),('friendship-conversations','friendship-conversations','Friendship and conversations',180)
ON CONFLICT ("id") DO UPDATE SET "displayName"=EXCLUDED."displayName", "sortOrder"=EXCLUDED."sortOrder", "isActive"=true;

INSERT INTO "interest_master" ("id", "categoryId", "code", "displayName", "iconKey", "sortOrder") VALUES
('live-music','music-entertainment','live-music','Live music','music',10),('singing','music-entertainment','singing','Singing','mic',20),('podcasts','music-entertainment','podcasts','Podcasts','headphones',30),('dance','music-entertainment','dance','Dance','music',40),
('movies','movies-tv','movies','Movies','film',10),('series','movies-tv','series','TV series','tv',20),('documentaries','movies-tv','documentaries','Documentaries','film',30),
('solo-travel','travel-adventure','solo-travel','Solo travel','plane',10),('road-trips','travel-adventure','road-trips','Road trips','car',20),('hiking','travel-adventure','hiking','Hiking','mountain',30),
('cooking','food-cooking','cooking','Cooking','chef-hat',10),('street-food','food-cooking','street-food','Street food','utensils',20),('coffee','food-cooking','coffee','Coffee','coffee',30),
('yoga','fitness-wellness','yoga','Yoga','activity',10),('running','fitness-wellness','running','Running','activity',20),('mental-wellness','fitness-wellness','mental-wellness','Mental wellness','heart',30),
('fiction','reading-literature','fiction','Fiction','book',10),('poetry','reading-literature','poetry','Poetry','book',20),('comics','reading-literature','comics','Comics','book',30),
('mobile-games','gaming','mobile-games','Mobile games','gamepad',10),('board-games','gaming','board-games','Board games','gamepad',20),
('cricket','sports','cricket','Cricket','trophy',10),('football','sports','football','Football','trophy',20),('badminton','sports','badminton','Badminton','trophy',30),
('illustration','art-design','illustration','Illustration','palette',10),('interior-design','art-design','interior-design','Interior design','palette',20),
('gadgets','technology','gadgets','Gadgets','cpu',10),('startups','technology','startups','Startups','lightbulb',20),
('street-style','fashion','street-style','Street style','shirt',10),('skincare','fashion','skincare','Skincare','sparkles',20),
('dogs','pets','dogs','Dogs','paw',10),('cats','pets','cats','Cats','paw',20),
('mobile-photography','photography','mobile-photography','Mobile photography','camera',10),('portrait-photography','photography','portrait-photography','Portrait photography','camera',20),
('entrepreneurship','career-business','entrepreneurship','Entrepreneurship','briefcase',10),('personal-finance','career-business','personal-finance','Personal finance','briefcase',20),
('learning','education','learning','Lifelong learning','graduation-cap',10),('languages','education','languages','Learning languages','languages',20),
('heritage','culture','heritage','Heritage and traditions','landmark',10),('festivals','culture','festivals','Festivals','sparkles',20),
('mindfulness','meditation','mindfulness','Mindfulness','brain',10),('breathwork','meditation','breathwork','Breathwork','wind',20),
('deep-talks','friendship-conversations','deep-talks','Deep conversations','messages',10),('making-friends','friendship-conversations','making-friends','Making new friends','users',20)
ON CONFLICT ("id") DO UPDATE SET "categoryId"=EXCLUDED."categoryId", "displayName"=EXCLUDED."displayName", "iconKey"=EXCLUDED."iconKey", "sortOrder"=EXCLUDED."sortOrder", "isActive"=true, "updatedAt"=CURRENT_TIMESTAMP;
