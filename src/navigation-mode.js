// Physical walking is the default. Keep the old explicit jump only for
// development / legacy regression routes, never as the ordinary entrance.
export function legacyPassageEnabled(search=globalThis.location?.search??''){
 return new URLSearchParams(search).get('legacyPassage')==='1';
}
