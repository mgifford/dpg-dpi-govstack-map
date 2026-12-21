/**
 * Canonical country names for declared country coverage (`project.deployment_countries`), keyed by
 * ISO 3166-1 alpha-2 code.
 *
 * Sources write the same country in different ways: the DPG Registry alone has sent
 * `Czechia (Czech Republic)`, `Myanmar [Burma]`, a truncated `Côte d` and a quoted
 * `"Eswatini (fmr. "Swaziland")"`. `resolveCountry` maps a label to one entry here, so each country
 * has one name and one code.
 *
 * Naming rule: the canonical name is the plain English short name. Most are the DPG Registry's own
 * spelling, so most labels do not change. Where a source adds a qualifier, a former name or a code,
 * the canonical name drops it. "Republic of the Congo" is used for CG so that it cannot be read as
 * the Democratic Republic of the Congo (CD). US is "United States", the name curated records and
 * deployment records use, though the registry writes "United States of America".
 *
 * Sub-national labels (an ISO 3166-2 subdivision such as Scotland) resolve to the country that
 * contains them, with the subdivision recorded; see `SUBDIVISIONS`. Dependent territories that have
 * their own ISO 3166-1 code (Greenland, Hong Kong, Puerto Rico) keep their own entry.
 *
 * Also used for an organization's `country` (`normalizeCountry`). Used at ingest time
 * (scripts/lib/normalize.ts) and at build time (the homepage total). Nothing here is sent to the
 * browser.
 */

export interface Country {
  /** ISO 3166-1 alpha-2 code, or XK for Kosovo (a user-assigned code; see below). */
  code: string;
  /** The canonical name written to `deployment_countries`. */
  name: string;
}

export interface ResolvedCountry extends Country {
  /** Set when the label named a subdivision of this country, e.g. "GB-SCT" for Scotland. */
  subdivision?: { code: string; name: string };
}

/** ISO 3166-1 alpha-2 code → canonical name. */
const COUNTRY_NAMES: Record<string, string> = {
  AD: "Andorra",
  AE: "United Arab Emirates",
  AF: "Afghanistan",
  AG: "Antigua and Barbuda",
  AI: "Anguilla",
  AL: "Albania",
  AM: "Armenia",
  AO: "Angola",
  AQ: "Antarctica",
  AR: "Argentina",
  AS: "American Samoa",
  AT: "Austria",
  AU: "Australia",
  AW: "Aruba",
  AX: "Åland Islands",
  AZ: "Azerbaijan",
  BA: "Bosnia and Herzegovina",
  BB: "Barbados",
  BD: "Bangladesh",
  BE: "Belgium",
  BF: "Burkina Faso",
  BG: "Bulgaria",
  BH: "Bahrain",
  BI: "Burundi",
  BJ: "Benin",
  BL: "Saint Barthélemy",
  BM: "Bermuda",
  BN: "Brunei",
  BO: "Bolivia",
  BQ: "Bonaire, Sint Eustatius and Saba",
  BR: "Brazil",
  BS: "Bahamas",
  BT: "Bhutan",
  BV: "Bouvet Island",
  BW: "Botswana",
  BY: "Belarus",
  BZ: "Belize",
  CA: "Canada",
  CC: "Cocos (Keeling) Islands",
  CD: "Democratic Republic of the Congo",
  CF: "Central African Republic",
  CG: "Republic of the Congo",
  CH: "Switzerland",
  CI: "Côte d'Ivoire",
  CK: "Cook Islands",
  CL: "Chile",
  CM: "Cameroon",
  CN: "China",
  CO: "Colombia",
  CR: "Costa Rica",
  CU: "Cuba",
  CV: "Cabo Verde",
  CW: "Curaçao",
  CX: "Christmas Island",
  CY: "Cyprus",
  CZ: "Czechia",
  DE: "Germany",
  DJ: "Djibouti",
  DK: "Denmark",
  DM: "Dominica",
  DO: "Dominican Republic",
  DZ: "Algeria",
  EC: "Ecuador",
  EE: "Estonia",
  EG: "Egypt",
  EH: "Western Sahara",
  ER: "Eritrea",
  ES: "Spain",
  ET: "Ethiopia",
  FI: "Finland",
  FJ: "Fiji",
  FK: "Falkland Islands",
  FM: "Micronesia",
  FO: "Faroe Islands",
  FR: "France",
  GA: "Gabon",
  GB: "United Kingdom",
  GD: "Grenada",
  GE: "Georgia",
  GF: "French Guiana",
  GG: "Guernsey",
  GH: "Ghana",
  GI: "Gibraltar",
  GL: "Greenland",
  GM: "Gambia",
  GN: "Guinea",
  GP: "Guadeloupe",
  GQ: "Equatorial Guinea",
  GR: "Greece",
  GS: "South Georgia and the South Sandwich Islands",
  GT: "Guatemala",
  GU: "Guam",
  GW: "Guinea-Bissau",
  GY: "Guyana",
  HK: "Hong Kong",
  HM: "Heard Island and McDonald Islands",
  HN: "Honduras",
  HR: "Croatia",
  HT: "Haiti",
  HU: "Hungary",
  ID: "Indonesia",
  IE: "Ireland",
  IL: "Israel",
  IM: "Isle of Man",
  IN: "India",
  IO: "British Indian Ocean Territory",
  IQ: "Iraq",
  IR: "Iran",
  IS: "Iceland",
  IT: "Italy",
  JE: "Jersey",
  JM: "Jamaica",
  JO: "Jordan",
  JP: "Japan",
  KE: "Kenya",
  KG: "Kyrgyzstan",
  KH: "Cambodia",
  KI: "Kiribati",
  KM: "Comoros",
  KN: "Saint Kitts and Nevis",
  KP: "North Korea",
  KR: "South Korea",
  KW: "Kuwait",
  KY: "Cayman Islands",
  KZ: "Kazakhstan",
  LA: "Laos",
  LB: "Lebanon",
  LC: "Saint Lucia",
  LI: "Liechtenstein",
  LK: "Sri Lanka",
  LR: "Liberia",
  LS: "Lesotho",
  LT: "Lithuania",
  LU: "Luxembourg",
  LV: "Latvia",
  LY: "Libya",
  MA: "Morocco",
  MC: "Monaco",
  MD: "Moldova",
  ME: "Montenegro",
  MF: "Saint Martin",
  MG: "Madagascar",
  MH: "Marshall Islands",
  MK: "North Macedonia",
  ML: "Mali",
  MM: "Myanmar",
  MN: "Mongolia",
  MO: "Macao",
  MP: "Northern Mariana Islands",
  MQ: "Martinique",
  MR: "Mauritania",
  MS: "Montserrat",
  MT: "Malta",
  MU: "Mauritius",
  MV: "Maldives",
  MW: "Malawi",
  MX: "Mexico",
  MY: "Malaysia",
  MZ: "Mozambique",
  NA: "Namibia",
  NC: "New Caledonia",
  NE: "Niger",
  NF: "Norfolk Island",
  NG: "Nigeria",
  NI: "Nicaragua",
  NL: "Netherlands",
  NO: "Norway",
  NP: "Nepal",
  NR: "Nauru",
  NU: "Niue",
  NZ: "New Zealand",
  OM: "Oman",
  PA: "Panama",
  PE: "Peru",
  PF: "French Polynesia",
  PG: "Papua New Guinea",
  PH: "Philippines",
  PK: "Pakistan",
  PL: "Poland",
  PM: "Saint Pierre and Miquelon",
  PN: "Pitcairn Islands",
  PR: "Puerto Rico",
  PS: "Palestine",
  PT: "Portugal",
  PW: "Palau",
  PY: "Paraguay",
  QA: "Qatar",
  RE: "Réunion",
  RO: "Romania",
  RS: "Serbia",
  RU: "Russia",
  RW: "Rwanda",
  SA: "Saudi Arabia",
  SB: "Solomon Islands",
  SC: "Seychelles",
  SD: "Sudan",
  SE: "Sweden",
  SG: "Singapore",
  SH: "Saint Helena, Ascension and Tristan da Cunha",
  SI: "Slovenia",
  SJ: "Svalbard and Jan Mayen",
  SK: "Slovakia",
  SL: "Sierra Leone",
  SM: "San Marino",
  SN: "Senegal",
  SO: "Somalia",
  SR: "Suriname",
  SS: "South Sudan",
  ST: "Sao Tome and Principe",
  SV: "El Salvador",
  SX: "Sint Maarten",
  SY: "Syria",
  SZ: "Eswatini",
  TC: "Turks and Caicos Islands",
  TD: "Chad",
  TF: "French Southern Territories",
  TG: "Togo",
  TH: "Thailand",
  TJ: "Tajikistan",
  TK: "Tokelau",
  TL: "Timor-Leste",
  TM: "Turkmenistan",
  TN: "Tunisia",
  TO: "Tonga",
  TR: "Turkey",
  TT: "Trinidad and Tobago",
  TV: "Tuvalu",
  TW: "Taiwan",
  TZ: "Tanzania",
  UA: "Ukraine",
  UG: "Uganda",
  UM: "United States Minor Outlying Islands",
  US: "United States",
  UY: "Uruguay",
  UZ: "Uzbekistan",
  VA: "Holy See",
  VC: "Saint Vincent and the Grenadines",
  VE: "Venezuela",
  VG: "British Virgin Islands",
  VI: "United States Virgin Islands",
  VN: "Vietnam",
  VU: "Vanuatu",
  WF: "Wallis and Futuna",
  WS: "Samoa",
  YE: "Yemen",
  YT: "Mayotte",
  ZA: "South Africa",
  ZM: "Zambia",
  ZW: "Zimbabwe",
  // Kosovo has no ISO 3166-1 code. XK is the user-assigned code used by the European Commission,
  // the IMF and Unicode CLDR.
  XK: "Kosovo"
};

/**
 * Other ways sources write a country. Matching ignores case, accents, the kind of apostrophe,
 * surrounding quotes, a leading "The", "&" for "and" and "St." for "Saint" (see `countryKey`), so
 * only genuinely different spellings are listed. Add a variant here when an ingest log reports an
 * unrecognised country label.
 */
const COUNTRY_ALIASES: Record<string, string> = {
  // Labels seen in the DPG Registry API (December 2026).
  'Eswatini (fmr. "Swaziland")': "SZ",
  "Côte d": "CI", // truncated at the apostrophe in the registry's community-health-toolkit record
  "Myanmar (formerly Burma)": "MM",
  "Myanmar [Burma]": "MM",
  "Democratic Republic of the Congo [DRC]": "CD",
  "Czechia (Czech Republic)": "CZ",
  "Congo (Congo-Brazzaville)": "CG",
  "Palestine State": "PS",

  // Former names and common alternatives.
  Swaziland: "SZ",
  "Ivory Coast": "CI",
  Burma: "MM",
  "Czech Republic": "CZ",
  "Republic of Côte d'Ivoire": "CI",
  "DR Congo": "CD",
  DRC: "CD",
  "Congo-Kinshasa": "CD",
  "Congo, Democratic Republic of the": "CD",
  "Congo, The Democratic Republic of the": "CD",
  Congo: "CG",
  "Congo-Brazzaville": "CG",
  "Congo, Republic of the": "CG",
  "State of Palestine": "PS",
  "Palestine, State of": "PS",
  "Palestinian Territories": "PS",
  USA: "US",
  US: "US",
  "United States of America": "US",
  "U.S.": "US",
  "U.S.A.": "US",
  UK: "GB",
  "Great Britain": "GB",
  "United Kingdom of Great Britain and Northern Ireland": "GB",
  "Cape Verde": "CV",
  "East Timor": "TL",
  Macedonia: "MK",
  "Republic of North Macedonia": "MK",
  Türkiye: "TR",
  "Vatican City": "VA",
  "Vatican City State": "VA",
  "Holy See (Vatican City State)": "VA",
  "Republic of Korea": "KR",
  "Korea, Republic of": "KR",
  Korea: "KR",
  "Democratic People's Republic of Korea": "KP",
  "Korea, Democratic People's Republic of": "KP",
  "Lao PDR": "LA",
  "Lao People's Democratic Republic": "LA",
  "Viet Nam": "VN",
  "Russian Federation": "RU",
  "Iran (Islamic Republic of)": "IR",
  "Iran, Islamic Republic of": "IR",
  "Syrian Arab Republic": "SY",
  "Bolivia (Plurinational State of)": "BO",
  "Venezuela (Bolivarian Republic of)": "VE",
  "Republic of Moldova": "MD",
  "Moldova, Republic of": "MD",
  "Micronesia (Federated States of)": "FM",
  "Federated States of Micronesia": "FM",
  "United Republic of Tanzania": "TZ",
  "Tanzania, United Republic of": "TZ",
  "Brunei Darussalam": "BN",
  "Kyrgyz Republic": "KG",
  "Slovak Republic": "SK",
  "Taiwan, Province of China": "TW",
  "Hong Kong SAR": "HK",
  "Hong Kong SAR China": "HK",
  Macau: "MO",
  Holland: "NL",
  "Gambia, The": "GM",
  "Bahamas, The": "BS",
  "Virgin Islands (British)": "VG",
  "Virgin Islands (U.S.)": "VI",

  // Unicode CLDR English names that differ from the canonical name by more than "&" or "St.".
  "Congo - Kinshasa": "CD",
  "Congo - Brazzaville": "CG",
  "Caribbean Netherlands": "BQ",
  "Macao SAR China": "MO",
  "Saint Helena": "SH",
  "Heard and McDonald Islands": "HM",
  "South Georgia and South Sandwich Islands": "GS",
  "Saint Vincent and Grenadines": "VC",
  "U.S. Outlying Islands": "UM",
  "U.S. Virgin Islands": "VI"
};

/**
 * Subdivisions (ISO 3166-2) that sources list as if they were countries. Each resolves to the
 * country that contains it, so `deployment_countries` stays a list of countries; the subdivision is
 * returned alongside for the ingest log. Decision recorded in docs/SCHEMA.md ("Country names").
 */
const SUBDIVISIONS: Record<string, { country: string; code: string }> = {
  Scotland: { country: "GB", code: "GB-SCT" },
  England: { country: "GB", code: "GB-ENG" },
  Wales: { country: "GB", code: "GB-WLS" },
  "Northern Ireland": { country: "GB", code: "GB-NIR" }
};

const QUOTE = /["“”„«»]/;

function quoteCount(value: string): number {
  return (value.match(/["“”„«»]/g) ?? []).length;
}

/**
 * Tidies a label as a source wrote it: trims it, collapses inner whitespace and removes quote marks
 * wrapped around the whole label (`"Eswatini (fmr. "Swaziland")"` → `Eswatini (fmr. "Swaziland")`).
 * A quote at one end is removed only when it has no partner, so quotes inside a label are kept.
 */
export function cleanCountryLabel(label: string): string {
  let cleaned = label.normalize("NFC").replace(/\s+/g, " ").trim();
  for (;;) {
    const first = QUOTE.test(cleaned.charAt(0));
    const last = cleaned.length > 1 && QUOTE.test(cleaned.charAt(cleaned.length - 1));
    const unpaired = quoteCount(cleaned) % 2 !== 0;
    if (first && last) cleaned = cleaned.slice(1, -1).trim();
    else if (first && unpaired) cleaned = cleaned.slice(1).trim();
    else if (last && unpaired) cleaned = cleaned.slice(0, -1).trim();
    else return cleaned;
  }
}

/** The comparison key for a label: case, accents, apostrophe style and small words ignored. */
export function countryKey(label: string): string {
  return cleanCountryLabel(label)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/["“”„«»]/g, '"')
    .replace(/\s*&\s*/g, " and ")
    .replace(/^the\s+/, "")
    .replace(/(^|\s)st\.?\s+/g, "$1saint ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildIndex(): Map<string, ResolvedCountry> {
  const index = new Map<string, ResolvedCountry>();
  const add = (label: string, entry: ResolvedCountry) => {
    const key = countryKey(label);
    const existing = index.get(key);
    if (existing && existing.code !== entry.code) {
      throw new Error(
        `Country label "${label}" matches both ${existing.code} and ${entry.code}; fix the table in src/lib/countries.ts.`
      );
    }
    if (!existing) index.set(key, entry);
  };

  for (const [code, name] of Object.entries(COUNTRY_NAMES)) {
    add(name, { code, name });
  }
  for (const [label, code] of Object.entries(COUNTRY_ALIASES)) {
    const name = COUNTRY_NAMES[code];
    if (!name) throw new Error(`Country alias "${label}" points to unknown code ${code}.`);
    add(label, { code, name });
  }
  for (const [label, subdivision] of Object.entries(SUBDIVISIONS)) {
    const name = COUNTRY_NAMES[subdivision.country];
    if (!name)
      throw new Error(`Subdivision "${label}" points to unknown code ${subdivision.country}.`);
    add(label, {
      code: subdivision.country,
      name,
      subdivision: { code: subdivision.code, name: label }
    });
  }
  return index;
}

const INDEX = buildIndex();

/**
 * The country a label names, or null when the label is not recognised. A subdivision resolves to
 * its country with `subdivision` set.
 */
export function resolveCountry(label: string): ResolvedCountry | null {
  const key = countryKey(label);
  if (!key) return null;
  return INDEX.get(key) ?? null;
}

/** Every canonical country, in code order. */
export function canonicalCountries(): Country[] {
  return Object.entries(COUNTRY_NAMES).map(([code, name]) => ({ code, name }));
}

/** True when the label is already written exactly as its canonical name. */
export function isCanonicalCountryName(label: string): boolean {
  const country = resolveCountry(label);
  return country !== null && !country.subdivision && country.name === label;
}
