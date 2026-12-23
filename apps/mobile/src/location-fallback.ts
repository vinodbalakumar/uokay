import type { AuthenticatedUserProfile, DeviceLocationEstimate } from "@uokay/contracts";
// Country codes only from IANA zone1970.tab (public domain), retrieved 2026-12-23. No coordinates.
// Shared timezones are intentionally retained as multiple candidates.
const timezoneCountries: Readonly<Record<string, readonly string[]>> = {"Europe/Andorra":["AD"],"Asia/Dubai":["AE","OM","RE","SC","TF"],"Asia/Kabul":["AF"],"Europe/Tirane":["AL"],"Asia/Yerevan":["AM"],"Antarctica/Casey":["AQ"],"Antarctica/Davis":["AQ"],"Antarctica/Mawson":["AQ"],"Antarctica/Palmer":["AQ"],"Antarctica/Rothera":["AQ"],"Antarctica/Troll":["AQ"],"Antarctica/Vostok":["AQ"],"America/Argentina/Buenos_Aires":["AR"],"America/Argentina/Cordoba":["AR"],"America/Argentina/Salta":["AR"],"America/Argentina/Jujuy":["AR"],"America/Argentina/Tucuman":["AR"],"America/Argentina/Catamarca":["AR"],"America/Argentina/La_Rioja":["AR"],"America/Argentina/San_Juan":["AR"],"America/Argentina/Mendoza":["AR"],"America/Argentina/San_Luis":["AR"],"America/Argentina/Rio_Gallegos":["AR"],"America/Argentina/Ushuaia":["AR"],"Pacific/Pago_Pago":["AS","UM"],"Europe/Vienna":["AT"],"Australia/Lord_Howe":["AU"],"Antarctica/Macquarie":["AU"],"Australia/Hobart":["AU"],"Australia/Melbourne":["AU"],"Australia/Sydney":["AU"],"Australia/Broken_Hill":["AU"],"Australia/Brisbane":["AU"],"Australia/Lindeman":["AU"],"Australia/Adelaide":["AU"],"Australia/Darwin":["AU"],"Australia/Perth":["AU"],"Australia/Eucla":["AU"],"Asia/Baku":["AZ"],"America/Barbados":["BB"],"Asia/Dhaka":["BD"],"Europe/Brussels":["BE","LU","NL"],"Europe/Sofia":["BG"],"Atlantic/Bermuda":["BM"],"America/La_Paz":["BO"],"America/Noronha":["BR"],"America/Belem":["BR"],"America/Fortaleza":["BR"],"America/Recife":["BR"],"America/Araguaina":["BR"],"America/Maceio":["BR"],"America/Bahia":["BR"],"America/Sao_Paulo":["BR"],"America/Campo_Grande":["BR"],"America/Cuiaba":["BR"],"America/Santarem":["BR"],"America/Porto_Velho":["BR"],"America/Boa_Vista":["BR"],"America/Manaus":["BR"],"America/Eirunepe":["BR"],"America/Rio_Branco":["BR"],"Asia/Thimphu":["BT"],"Europe/Minsk":["BY"],"America/Belize":["BZ"],"America/St_Johns":["CA"],"America/Halifax":["CA"],"America/Glace_Bay":["CA"],"America/Moncton":["CA"],"America/Goose_Bay":["CA"],"America/Toronto":["CA","BS"],"America/Iqaluit":["CA"],"America/Winnipeg":["CA"],"America/Resolute":["CA"],"America/Rankin_Inlet":["CA"],"America/Regina":["CA"],"America/Swift_Current":["CA"],"America/Edmonton":["CA"],"America/Cambridge_Bay":["CA"],"America/Inuvik":["CA"],"America/Vancouver":["CA"],"America/Dawson_Creek":["CA"],"America/Fort_Nelson":["CA"],"America/Whitehorse":["CA"],"America/Dawson":["CA"],"Europe/Zurich":["CH","DE","LI"],"Africa/Abidjan":["CI","BF","GH","GM","GN","IS","ML","MR","SH","SL","SN","TG"],"Pacific/Rarotonga":["CK"],"America/Santiago":["CL"],"America/Coyhaique":["CL"],"America/Punta_Arenas":["CL"],"Pacific/Easter":["CL"],"Asia/Shanghai":["CN"],"Asia/Urumqi":["CN"],"America/Bogota":["CO"],"America/Costa_Rica":["CR"],"America/Havana":["CU"],"Atlantic/Cape_Verde":["CV"],"Asia/Nicosia":["CY"],"Asia/Famagusta":["CY"],"Europe/Prague":["CZ","SK"],"Europe/Berlin":["DE","DK","NO","SE","SJ"],"America/Santo_Domingo":["DO"],"Africa/Algiers":["DZ"],"America/Guayaquil":["EC"],"Pacific/Galapagos":["EC"],"Europe/Tallinn":["EE"],"Africa/Cairo":["EG"],"Africa/El_Aaiun":["EH"],"Europe/Madrid":["ES"],"Africa/Ceuta":["ES"],"Atlantic/Canary":["ES"],"Europe/Helsinki":["FI","AX"],"Pacific/Fiji":["FJ"],"Atlantic/Stanley":["FK"],"Pacific/Kosrae":["FM"],"Atlantic/Faroe":["FO"],"Europe/Paris":["FR","MC"],"Europe/London":["GB","GG","IM","JE"],"Asia/Tbilisi":["GE"],"America/Cayenne":["GF"],"Europe/Gibraltar":["GI"],"America/Nuuk":["GL"],"America/Danmarkshavn":["GL"],"America/Scoresbysund":["GL"],"America/Thule":["GL"],"Europe/Athens":["GR"],"Atlantic/South_Georgia":["GS"],"America/Guatemala":["GT"],"Pacific/Guam":["GU","MP"],"Africa/Bissau":["GW"],"America/Guyana":["GY"],"Asia/Hong_Kong":["HK"],"America/Tegucigalpa":["HN"],"America/Port-au-Prince":["HT"],"Europe/Budapest":["HU"],"Asia/Jakarta":["ID"],"Asia/Pontianak":["ID"],"Asia/Makassar":["ID"],"Asia/Jayapura":["ID"],"Europe/Dublin":["IE"],"Asia/Jerusalem":["IL"],"Asia/Kolkata":["IN"],"Indian/Chagos":["IO"],"Asia/Baghdad":["IQ"],"Asia/Tehran":["IR"],"Europe/Rome":["IT","SM","VA"],"America/Jamaica":["JM"],"Asia/Amman":["JO"],"Asia/Tokyo":["JP","AU"],"Africa/Nairobi":["KE","DJ","ER","ET","KM","MG","SO","TZ","UG","YT"],"Asia/Bishkek":["KG"],"Pacific/Tarawa":["KI","MH","TV","UM","WF"],"Pacific/Kanton":["KI"],"Pacific/Kiritimati":["KI"],"Asia/Pyongyang":["KP"],"Asia/Seoul":["KR"],"Asia/Almaty":["KZ"],"Asia/Qyzylorda":["KZ"],"Asia/Qostanay":["KZ"],"Asia/Aqtobe":["KZ"],"Asia/Aqtau":["KZ"],"Asia/Atyrau":["KZ"],"Asia/Oral":["KZ"],"Asia/Beirut":["LB"],"Asia/Colombo":["LK"],"Africa/Monrovia":["LR"],"Europe/Vilnius":["LT"],"Europe/Riga":["LV"],"Africa/Tripoli":["LY"],"Africa/Casablanca":["MA"],"Europe/Chisinau":["MD"],"Pacific/Kwajalein":["MH"],"Asia/Yangon":["MM","CC"],"Asia/Ulaanbaatar":["MN"],"Asia/Hovd":["MN"],"Asia/Macau":["MO"],"America/Martinique":["MQ"],"Europe/Malta":["MT"],"Indian/Mauritius":["MU"],"Indian/Maldives":["MV","TF"],"America/Mexico_City":["MX"],"America/Cancun":["MX"],"America/Merida":["MX"],"America/Monterrey":["MX"],"America/Matamoros":["MX"],"America/Chihuahua":["MX"],"America/Ciudad_Juarez":["MX"],"America/Ojinaga":["MX"],"America/Mazatlan":["MX"],"America/Bahia_Banderas":["MX"],"America/Hermosillo":["MX"],"America/Tijuana":["MX"],"Asia/Kuching":["MY","BN"],"Africa/Maputo":["MZ","BI","BW","CD","MW","RW","ZM","ZW"],"Africa/Windhoek":["NA"],"Pacific/Noumea":["NC"],"Pacific/Norfolk":["NF"],"Africa/Lagos":["NG","AO","BJ","CD","CF","CG","CM","GA","GQ","NE"],"America/Managua":["NI"],"Asia/Kathmandu":["NP"],"Pacific/Nauru":["NR"],"Pacific/Niue":["NU"],"Pacific/Auckland":["NZ","AQ"],"Pacific/Chatham":["NZ"],"America/Panama":["PA","CA","KY"],"America/Lima":["PE"],"Pacific/Tahiti":["PF"],"Pacific/Marquesas":["PF"],"Pacific/Gambier":["PF"],"Pacific/Port_Moresby":["PG","AQ","FM"],"Pacific/Bougainville":["PG"],"Asia/Manila":["PH"],"Asia/Karachi":["PK"],"Europe/Warsaw":["PL"],"America/Miquelon":["PM"],"Pacific/Pitcairn":["PN"],"America/Puerto_Rico":["PR","AG","CA","AI","AW","BL","BQ","CW","DM","GD","GP","KN","LC","MF","MS","SX","TT","VC","VG","VI"],"Asia/Gaza":["PS"],"Asia/Hebron":["PS"],"Europe/Lisbon":["PT"],"Atlantic/Madeira":["PT"],"Atlantic/Azores":["PT"],"Pacific/Palau":["PW"],"America/Asuncion":["PY"],"Asia/Qatar":["QA","BH"],"Europe/Bucharest":["RO"],"Europe/Belgrade":["RS","BA","HR","ME","MK","SI"],"Europe/Kaliningrad":["RU"],"Europe/Moscow":["RU"],"Europe/Simferopol":["RU","UA"],"Europe/Kirov":["RU"],"Europe/Volgograd":["RU"],"Europe/Astrakhan":["RU"],"Europe/Saratov":["RU"],"Europe/Ulyanovsk":["RU"],"Europe/Samara":["RU"],"Asia/Yekaterinburg":["RU"],"Asia/Omsk":["RU"],"Asia/Novosibirsk":["RU"],"Asia/Barnaul":["RU"],"Asia/Tomsk":["RU"],"Asia/Novokuznetsk":["RU"],"Asia/Krasnoyarsk":["RU"],"Asia/Irkutsk":["RU"],"Asia/Chita":["RU"],"Asia/Yakutsk":["RU"],"Asia/Khandyga":["RU"],"Asia/Vladivostok":["RU"],"Asia/Ust-Nera":["RU"],"Asia/Magadan":["RU"],"Asia/Sakhalin":["RU"],"Asia/Srednekolymsk":["RU"],"Asia/Kamchatka":["RU"],"Asia/Anadyr":["RU"],"Asia/Riyadh":["SA","AQ","KW","YE"],"Pacific/Guadalcanal":["SB","FM"],"Africa/Khartoum":["SD"],"Asia/Singapore":["SG","AQ","MY"],"America/Paramaribo":["SR"],"Africa/Juba":["SS"],"Africa/Sao_Tome":["ST"],"America/El_Salvador":["SV"],"Asia/Damascus":["SY"],"America/Grand_Turk":["TC"],"Africa/Ndjamena":["TD"],"Asia/Bangkok":["TH","CX","KH","LA","VN"],"Asia/Dushanbe":["TJ"],"Pacific/Fakaofo":["TK"],"Asia/Dili":["TL"],"Asia/Ashgabat":["TM"],"Africa/Tunis":["TN"],"Pacific/Tongatapu":["TO"],"Europe/Istanbul":["TR"],"Asia/Taipei":["TW"],"Europe/Kyiv":["UA"],"America/New_York":["US"],"America/Detroit":["US"],"America/Kentucky/Louisville":["US"],"America/Kentucky/Monticello":["US"],"America/Indiana/Indianapolis":["US"],"America/Indiana/Vincennes":["US"],"America/Indiana/Winamac":["US"],"America/Indiana/Marengo":["US"],"America/Indiana/Petersburg":["US"],"America/Indiana/Vevay":["US"],"America/Chicago":["US"],"America/Indiana/Tell_City":["US"],"America/Indiana/Knox":["US"],"America/Menominee":["US"],"America/North_Dakota/Center":["US"],"America/North_Dakota/New_Salem":["US"],"America/North_Dakota/Beulah":["US"],"America/Denver":["US"],"America/Boise":["US"],"America/Phoenix":["US","CA"],"America/Los_Angeles":["US"],"America/Anchorage":["US"],"America/Juneau":["US"],"America/Sitka":["US"],"America/Metlakatla":["US"],"America/Yakutat":["US"],"America/Nome":["US"],"America/Adak":["US"],"Pacific/Honolulu":["US"],"America/Montevideo":["UY"],"Asia/Samarkand":["UZ"],"Asia/Tashkent":["UZ"],"America/Caracas":["VE"],"Asia/Ho_Chi_Minh":["VN"],"Pacific/Efate":["VU"],"Pacific/Apia":["WS"],"Africa/Johannesburg":["ZA","LS","SZ"]};

const ISO_COUNTRIES = new Set("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" "));
function normalizedCode(value: string | null | undefined): string | null {
  if (!value || !/^[A-Za-z]{2}$/.test(value)) return null;
  const code = value.toUpperCase();
  return ISO_COUNTRIES.has(code) ? code : null;
}
const zoneAliases: Readonly<Record<string, string>> = {
  "Asia/Calcutta": "Asia/Kolkata", "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon", "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Europe/Kiev": "Europe/Kyiv", "America/Godthab": "America/Nuuk",
  "US/Arizona": "America/Phoenix", "US/Eastern": "America/New_York",
  "US/Pacific": "America/Los_Angeles", "US/Central": "America/Chicago",
  "US/Mountain": "America/Denver", "Australia/NSW": "Australia/Sydney",
  "Japan": "Asia/Tokyo", "PRC": "Asia/Shanghai", "ROK": "Asia/Seoul",
};
export function countryFromDeviceRegion(timezone: string | null | undefined, region: string | null | undefined): string | null {
  const locale = normalizedCode(region);
  const zone = timezone ? (Object.hasOwn(zoneAliases, timezone) ? zoneAliases[timezone]! : timezone) : "";
  const candidates = (Object.hasOwn(timezoneCountries, zone) ? timezoneCountries[zone]! : []).filter(code => normalizedCode(code) !== null);
  if (candidates.length === 1) return candidates[0]!;
  // A shared timezone is ambiguous; the explicit device region can disambiguate
  // only a country actually in the IANA overlap set. Unknown timezone -> locale estimate.
  if (candidates.length > 1) return locale && candidates.includes(locale) ? locale : null;
  return locale;
}

type Profile = Pick<AuthenticatedUserProfile, "autoLocationEnabled" | "locationSource" | "locationCity" | "locationState" | "locationCountry" | "locationCountryCode">;
type Operations<T extends Profile> = {
  gps: () => Promise<DeviceLocationEstimate | null>;
  submit: (estimate: DeviceLocationEstimate) => Promise<T>;
  internet: () => Promise<T>;
  estimatedCountry: () => string | null;
  active?: () => boolean;
};
export async function resolveApproximateLocation<T extends Profile>(profile: T, ops: Operations<T>): Promise<T> {
  let best = profile;
  const allowed = () => best.autoLocationEnabled && (ops.active?.() ?? true);
  if (!allowed()) return best;
  // Explicit consent precedes any native permission or network location attempt.
  let gps: DeviceLocationEstimate | null = null;
  try { gps = await ops.gps(); } catch { /* denied, unavailable or timed out */ }
  if (!allowed()) return best;
  if (gps?.source === "DEVICE_GPS") {
    try {
      best = await ops.submit(gps);
      // City or state available: don't query internet on successful GPS.
      if (gps.city || gps.state) return best;
      if (best.locationCity || best.locationState) return best;
    } catch { /* server temporarily unavailable, use next best option */ }
  }
  if (!allowed()) return best;
  try { best = await ops.internet(); } catch { /* trusted internet GeoIP off/unavailable */ }
  if (!allowed()) return best;
  // Don't downgrade any retained GPS or trusted-IP result, even country-only.
  if ((best.locationSource === "DEVICE_GPS" || best.locationSource === "IP_GEOLOCATION") &&
      (best.locationCity || best.locationState || best.locationCountry)) return best;
  const code = normalizedCode(ops.estimatedCountry());
  if (!code || !allowed()) return best;
  if (best.locationSource === "DEVICE_REGION" && best.locationCountryCode === code) return best;
  try { return await ops.submit({ source: "DEVICE_REGION", countryCode: code }); }
  catch { return best; }
}

/** Native lookup/API failures must settle quickly; no late response changes privacy or coordinates. */
export async function limited<T>(work: () => Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([Promise.resolve().then(work), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Location lookup timed out")), ms);
    })]);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}

