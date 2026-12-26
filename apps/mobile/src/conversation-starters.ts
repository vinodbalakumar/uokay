export const STARTER_LANGUAGES = [
  { id: "en", label: "English" }, { id: "hi", label: "Hindi" }, { id: "te", label: "Telugu" },
] as const;
export const STARTER_TOPICS = [
  { id: "music", label: "Music" }, { id: "food", label: "Food" },
  { id: "travel", label: "Travel" }, { id: "hobbies", label: "Hobbies" },
] as const;
export const STARTER_MOODS = [
  { id: "warm", label: "Warm-up" }, { id: "playful", label: "Playful" }, { id: "thoughtful", label: "Thoughtful" },
] as const;
export type StarterLanguage = typeof STARTER_LANGUAGES[number]["id"];
export type StarterTopic = typeof STARTER_TOPICS[number]["id"];
export type StarterMood = typeof STARTER_MOODS[number]["id"];

type Choices = readonly [string, string];
const curated: Record<StarterLanguage, Record<StarterTopic, Record<StarterMood, Choices>>> = {
  en: {
    music: {
      warm: ["What song always puts you in a good mood?", "What kind of music do you enjoy on a quiet day?"],
      playful: ["If today had a soundtrack, what would be the first song?", "Which song would you choose for a road-trip singalong?"],
      thoughtful: ["What music reminds you of a happy memory?", "Has a song ever helped you see something differently?"],
    },
    food: {
      warm: ["What's your favourite comfort food?", "What's one dish you enjoy cooking or ordering?"],
      playful: ["If you could invent a new snack, what would it be?", "Which food would win a taste-test challenge for you?"],
      thoughtful: ["What dish brings back a happy memory?", "What have you learned from trying food from a different culture?"],
    },
    travel: {
      warm: ["Do you prefer a beach day or a mountain walk?", "What's a place you'd love to visit someday?"],
      playful: ["If you had a surprise free day, where would you explore?", "Would you choose a scenic train trip or a road trip?"],
      thoughtful: ["What does exploring a new place teach you?", "What kind of trip makes you feel recharged?"],
    },
    hobbies: {
      warm: ["What do you enjoy doing in your free time?", "What's a hobby you'd like to try someday?"],
      playful: ["If you could instantly learn a fun skill, what would it be?", "Which hobby would you invite a friend to try with you?"],
      thoughtful: ["What activity helps you slow down and recharge?", "What has a hobby taught you about patience or creativity?"],
    },
  },
  hi: {
    music: {
      warm: ["कौन सा गाना हमेशा आपका मूड अच्छा कर देता है?", "शांत दिन में आप किस तरह का संगीत सुनना पसंद करते हैं?"],
      playful: ["आज के दिन का पहला गाना कौन सा होगा?", "रोड ट्रिप पर साथ गाने के लिए कौन सा गाना चुनेंगे?"],
      thoughtful: ["कौन सा संगीत आपको किसी खुशहाल याद की याद दिलाता है?", "क्या किसी गाने ने कभी आपकी सोच बदलने में मदद की है?"],
    },
    food: {
      warm: ["आपका पसंदीदा आराम देने वाला खाना क्या है?", "कौन सा व्यंजन बनाना या मँगवाना आपको पसंद है?"],
      playful: ["अगर आप नया नाश्ता बना सकें तो वह कैसा होगा?", "स्वाद की प्रतियोगिता में आपका पसंदीदा खाना कौन सा जीतेगा?"],
      thoughtful: ["कौन सा व्यंजन आपको कोई खुशहाल याद दिलाता है?", "दूसरी संस्कृति के खाने से आपने क्या नया सीखा है?"],
    },
    travel: {
      warm: ["आप समुद्र तट पर जाना पसंद करेंगे या पहाड़ों में घूमना?", "किस जगह पर आप कभी जाना चाहेंगे?"],
      playful: ["अचानक एक दिन छुट्टी मिले तो कहाँ घूमना चाहेंगे?", "सुंदर नज़ारों वाली ट्रेन यात्रा चुनेंगे या रोड ट्रिप?"],
      thoughtful: ["नई जगह घूमने से आपको क्या सीख मिलती है?", "किस तरह की यात्रा से आपको नई ऊर्जा मिलती है?"],
    },
    hobbies: {
      warm: ["खाली समय में आपको क्या करना पसंद है?", "कौन सा नया शौक आप कभी आज़माना चाहेंगे?"],
      playful: ["अगर तुरंत कोई मज़ेदार हुनर सीख सकें तो क्या चुनेंगे?", "किस शौक को किसी दोस्त के साथ आज़माना चाहेंगे?"],
      thoughtful: ["कौन सी गतिविधि आपको शांत और तरोताज़ा करती है?", "आपके किसी शौक ने आपको धैर्य या रचनात्मकता के बारे में क्या सिखाया है?"],
    },
  },
  te: {
    music: {
      warm: ["ఏ పాట వింటే మీ మూడ్ ఎప్పుడూ బాగుపడుతుంది?", "ప్రశాంతమైన రోజున ఎలాంటి సంగీతం వినడం ఇష్టం?"],
      playful: ["ఈ రోజుకు ఒక పాట ఎంచుకుంటే ఏది ఎంచుకుంటారు?", "రోడ్ ట్రిప్‌లో కలిసి పాడటానికి ఏ పాట ఎంచుకుంటారు?"],
      thoughtful: ["ఏ సంగీతం మీకు ఒక సంతోషకరమైన జ్ఞాపకాన్ని గుర్తుచేస్తుంది?", "ఏదైనా పాట మీ ఆలోచనను కొత్త దిశలో చూడటానికి సహాయపడిందా?"],
    },
    food: {
      warm: ["మీకు హాయిగా అనిపించే ఇష్టమైన ఆహారం ఏది?", "మీకు వండుకోవడం లేదా ఆర్డర్ చేయడం ఇష్టమైన వంటకం ఏది?"],
      playful: ["ఒక కొత్త స్నాక్ తయారు చేయగలిగితే ఎలా చేస్తారు?", "రుచి పోటీలో మీకు ఇష్టమైన ఏ ఆహారం గెలుస్తుంది?"],
      thoughtful: ["ఏ వంటకం మీకు సంతోషకరమైన జ్ఞాపకాన్ని గుర్తుచేస్తుంది?", "వేరే సంస్కృతి ఆహారం రుచి చూసి మీరు ఏం నేర్చుకున్నారు?"],
    },
    travel: {
      warm: ["సముద్ర తీరానికి వెళ్లడం ఇష్టమా, కొండల్లో నడవడం ఇష్టమా?", "ఎప్పుడైనా చూడాలనుకునే ప్రదేశం ఏది?"],
      playful: ["అనుకోకుండా ఒక రోజు సెలవు దొరికితే ఎక్కడ తిరుగుతారు?", "అందమైన దృశ్యాలతో రైలు ప్రయాణం లేదా రోడ్ ట్రిప్ ఏది ఎంచుకుంటారు?"],
      thoughtful: ["కొత్త ప్రదేశాన్ని చూడటం మీకు ఏం నేర్పుతుంది?", "ఎలాంటి ప్రయాణం మీకు కొత్త ఉత్సాహాన్ని ఇస్తుంది?"],
    },
    hobbies: {
      warm: ["ఖాళీ సమయంలో ఏం చేయడం మీకు ఇష్టం?", "ఎప్పుడైనా ప్రయత్నించాలనుకునే కొత్త హాబీ ఏది?"],
      playful: ["ఒక సరదా నైపుణ్యాన్ని వెంటనే నేర్చుకోగలిగితే ఏది ఎంచుకుంటారు?", "మిత్రుడితో కలిసి ఏ హాబీ ప్రయత్నించాలనుకుంటారు?"],
      thoughtful: ["ఏ పని మీకు ప్రశాంతతను, కొత్త ఉత్సాహాన్ని ఇస్తుంది?", "మీ హాబీ ఓర్పు లేదా సృజనాత్మకత గురించి మీకు ఏం నేర్పింది?"],
    },
  },
};

/** Explicit selections only. No profile, chat, audio, inference, or provider. */
export function getConversationStarters(language: unknown, topic: unknown, mood: unknown): Choices | readonly [] {
  if (!STARTER_LANGUAGES.some(option => option.id === language) ||
      !STARTER_TOPICS.some(option => option.id === topic) ||
      !STARTER_MOODS.some(option => option.id === mood)) return [];
  return curated[language as StarterLanguage][topic as StarterTopic][mood as StarterMood];
}
