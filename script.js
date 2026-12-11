const menuToggle = document.querySelector(".menu-toggle");
const navMenu = document.querySelector(".nav-menu");
const themeToggle = document.querySelector(".theme-toggle");
const toast = document.querySelector("#toast");
let toastTimer;

function scrollToElement(element, block = "start") {
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  element.scrollIntoView({ behavior, block });
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2600);
}

menuToggle.addEventListener("click", () => {
  const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
  menuToggle.setAttribute("aria-expanded", String(!isOpen));
  menuToggle.setAttribute("aria-label", isOpen ? "Open navigation menu" : "Close navigation menu");
  navMenu.classList.toggle("is-open", !isOpen);
});

navMenu.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    navMenu.classList.remove("is-open");
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "Open navigation menu");
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || menuToggle.getAttribute("aria-expanded") !== "true") return;
  navMenu.classList.remove("is-open");
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Open navigation menu");
  menuToggle.focus();
});

const themeStorageKey = "strawberry-theme";

function applyTheme(isDark) {
  document.body.classList.toggle("theme-dark", isDark);
  themeToggle.setAttribute("aria-label", isDark ? "Switch to light theme" : "Switch to dark theme");
  themeToggle.querySelector("span").textContent = isDark ? "☀" : "☾";
  document.querySelector('meta[name="theme-color"]').content = isDark ? "#21182D" : "#fff8fc";
}

if (localStorage.getItem(themeStorageKey) === "dark") {
  applyTheme(true);
}

themeToggle.addEventListener("click", () => {
  const isDark = !document.body.classList.contains("theme-dark");
  applyTheme(isDark);
  localStorage.setItem(themeStorageKey, isDark ? "dark" : "light");
});

const catalogueGrid = document.querySelector("#catalogue-grid");
const catalogueNotice = document.querySelector("#catalogue-notice");
const catalogueFilters = document.querySelector("#catalogue-filters");
const catalogueSearch = document.querySelector("#catalogue-search");
const catalogueCountry = document.querySelector("#catalogue-country");
const otherCountrySelect = document.querySelector("#other-country-select");
const catalogueGenre = document.querySelector("#catalogue-genre");
const catalogueSort = document.querySelector("#catalogue-sort");
const catalogueFavoritesButton = document.querySelector("#catalogue-favorites");
const catalogueError = document.querySelector("#catalogue-error");
const catalogueRetry = document.querySelector("#catalogue-retry");
const catalogueStatus = document.querySelector("#catalogue-status");
const catalogueEmpty = document.querySelector("#catalogue-empty");
const catalogueDialog = document.querySelector("#catalogue-dialog");
const catalogueDialogTitle = document.querySelector("#catalogue-dialog-title");
const catalogueDialogLabel = document.querySelector("#catalogue-dialog-label");
const catalogueDialogMeta = document.querySelector("#catalogue-dialog-meta");
const catalogueDialogDescription = document.querySelector("#catalogue-dialog-description");
const catalogueDialogGenres = document.querySelector("#catalogue-dialog-genres");
const catalogueDialogFacts = document.querySelector("#catalogue-detail-facts");
const catalogueDialogNote = document.querySelector("#catalogue-dialog-note");
const catalogueDialogSources = document.querySelector("#catalogue-dialog-sources");
const catalogueSourcesHeading = document.querySelector("#catalogue-sources-heading");
const catalogueDialogViewingLinks = document.querySelector("#catalogue-dialog-viewing-links");
const catalogueViewingHeading = document.querySelector("#catalogue-viewing-heading");
const catalogueDetailFavorite = document.querySelector("#catalogue-detail-favorite");
const catalogueFavoritesKey = "strawberry-drama-favorites";
const catalogueApiPageSize = 100;
const catalogueApiMaxPages = 1000;
const catalogueArtworkThemes = new Set(["rose", "lavender", "peach", "sky"]);
const catalogueAiringStatuses = new Set(["airing", "upcoming", "completed", "unknown"]);
const catalogueGenreGroups = new Set(["genre", "trope", "setting", "tone"]);
const catalogueBlClassifications = new Set(["bl", "bromance", "bl-adjacent", "not-bl", "unknown"]);
const catalogueBlClassificationLabels = new Map([
  ["bl", "BL"],
  ["bromance", "Bromance"],
  ["bl-adjacent", "BL-adjacent"],
  ["not-bl", "Not BL"],
  ["unknown", "Unclassified"]
]);
const catalogueTextOrder = new Intl.Collator(undefined, { sensitivity: "base" });
let catalogueDramas = [];
let catalogueCountryNames = new Map();
let catalogueGenreNames = new Map();
let currentCatalogueDramaId = "";
let catalogueFavoritesOnly = false;
let catalogueLoadError = "";
let catalogueLoadWarning = "";
let catalogueStorageError = "";
let catalogueDataSource = "";
let catalogueLoadPromise = null;
const catalogueDetailCache = new Map();

function updateCatalogueError() {
  const messages = [catalogueLoadError, catalogueLoadWarning, catalogueStorageError].filter(Boolean);
  catalogueError.textContent = messages.join(" ");
  catalogueError.hidden = messages.length === 0;
}

function readCatalogueFavorites() {
  try {
    const stored = JSON.parse(localStorage.getItem(catalogueFavoritesKey) || "[]");
    if (!Array.isArray(stored) || stored.some((id) => typeof id !== "string")) {
      throw new Error("Saved favorites are not in the expected format.");
    }
    return new Set(stored);
  } catch (error) {
    catalogueStorageError = "Saved favorites could not be read from this browser. You can still browse the catalogue.";
    updateCatalogueError();
    return new Set();
  }
}

let catalogueFavorites = readCatalogueFavorites();

function isNonEmptyText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isOptionalIsoDate(value) {
  return value === null || isIsoDate(value);
}

function isHttpsUrl(value) {
  return typeof value === "string" && /^https:\/\/\S+$/i.test(value);
}

function validateCountries(payload) {
  if (!payload || payload.schemaVersion !== 1 || payload.codeSystem !== "ISO 3166-1 alpha-2" || !Array.isArray(payload.countries)) {
    throw new Error("data/countries.json does not match the supported country format.");
  }
  const countries = new Map();
  payload.countries.forEach((country, index) => {
    if (!country || !/^[A-Z]{2}$/.test(country.code) || !isNonEmptyText(country.name) || countries.has(country.code)) {
      throw new Error(`Country entry ${index + 1} has an invalid or duplicate code.`);
    }
    countries.set(country.code, country.name);
  });
  if (countries.size < 249) {
    throw new Error("The country reference is incomplete; expected all 249 ISO country and territory entries.");
  }
  return countries;
}

function validateGenres(payload) {
  if (!payload || payload.schemaVersion !== 1 || !Array.isArray(payload.genres)) {
    throw new Error("data/genres.json does not match the supported genre format.");
  }
  const genres = new Map();
  payload.genres.forEach((genre, index) => {
    if (!genre || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(genre.id) || !isNonEmptyText(genre.name)
      || !catalogueGenreGroups.has(genre.group) || genres.has(genre.id)) {
      throw new Error(`Genre entry ${index + 1} has invalid or duplicate information.`);
    }
    genres.set(genre.id, { name: genre.name, group: genre.group });
  });
  return genres;
}

function hasValidSources(sources) {
  return Array.isArray(sources) && sources.every((source) => source
    && isNonEmptyText(source.label)
    && isHttpsUrl(source.url));
}

function hasValidTitles(titles) {
  const validTitle = (title) => title
    && isNonEmptyText(title.text)
    && (title.language === null || title.language === undefined || isNonEmptyText(title.language));
  return titles
    && validTitle(titles.original)
    && Array.isArray(titles.alternate)
    && titles.alternate.every(validTitle);
}

function hasValidProductionInfo(drama, countries, genres) {
  const hasCountries = Array.isArray(drama.countryCodes)
    && drama.countryCodes.length > 0
    && new Set(drama.countryCodes).size === drama.countryCodes.length
    && drama.countryCodes.every((code) => countries.has(code));
  const hasGenres = Array.isArray(drama.genres)
    && drama.genres.length > 0
    && new Set(drama.genres).size === drama.genres.length
    && drama.genres.every((id) => genres.has(id));
  const hasCast = Array.isArray(drama.cast) && drama.cast.every((person) => person
    && isNonEmptyText(person.name)
    && (person.role === null || person.role === undefined || typeof person.role === "string")
    && (person.character === null || person.character === undefined || typeof person.character === "string"));
  const hasCompanies = Array.isArray(drama.productionCompanies) && drama.productionCompanies.every((company) => company
    && isNonEmptyText(company.name)
    && (company.countryCode === null || company.countryCode === undefined || countries.has(company.countryCode)));
  const hasReleaseDates = drama.releaseDates
    && isOptionalIsoDate(drama.releaseDates.start)
    && isOptionalIsoDate(drama.releaseDates.end)
    && (!drama.releaseDates.start || !drama.releaseDates.end || drama.releaseDates.start <= drama.releaseDates.end);
  const hasEpisodeCount = drama.episodeCount === null
    || (Number.isInteger(drama.episodeCount) && drama.episodeCount > 0);
  const hasViewingLinks = Array.isArray(drama.officialViewingLinks) && drama.officialViewingLinks.every((link) => link
    && isNonEmptyText(link.platform)
    && isHttpsUrl(link.url)
    && link.isOfficial === true
    && (link.availableInCountries === undefined
      || (Array.isArray(link.availableInCountries) && link.availableInCountries.every((code) => countries.has(code))))
    && (link.languageCodes === undefined
      || (Array.isArray(link.languageCodes) && link.languageCodes.every(isNonEmptyText))));
  const hasImageCredit = drama.poster && (drama.poster.url === null
    ? drama.poster.imageCredit === null
    : drama.poster.imageCredit
      && isNonEmptyText(drama.poster.imageCredit.attribution)
      && isHttpsUrl(drama.poster.imageCredit.sourceUrl)
      && isNonEmptyText(drama.poster.imageCredit.license));
  const hasPoster = drama.poster
    && (drama.poster.url === null || isHttpsUrl(drama.poster.url))
    && hasImageCredit;
  const hasExternalIds = Array.isArray(drama.externalIds) && drama.externalIds.every((externalId) => externalId
    && isNonEmptyText(externalId.provider)
    && isNonEmptyText(externalId.id)
    && (externalId.url === null || externalId.url === undefined || isHttpsUrl(externalId.url)));

  return hasValidTitles(drama.titles)
    && hasCountries
    && hasGenres
    && hasCast
    && hasCompanies
    && hasReleaseDates
    && hasEpisodeCount
    && catalogueAiringStatuses.has(drama.airingStatus)
    && hasViewingLinks
    && hasPoster
    && hasExternalIds;
}

function validateCatalogue(payload, countries, genres) {
  if (!payload || payload.schemaVersion !== 3 || !Array.isArray(payload.dramas) || !isNonEmptyText(payload.notice)) {
    throw new Error("data/dramas.json does not match the supported drama schema.");
  }

  const ids = new Set();
  payload.dramas.forEach((drama, index) => {
    if (!drama || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(drama.id)
      || !isNonEmptyText(drama.synopsis)
      || !isNonEmptyText(drama.dataProvider)
      || !isOptionalIsoDate(drama.lastUpdated)
    || !catalogueBlClassifications.has(drama.blClassification)
      || !catalogueArtworkThemes.has(drama.artworkTheme)
      || !hasValidProductionInfo(drama, countries, genres)
      || ids.has(drama.id)) {
      throw new Error(`Drama record ${index + 1} is incomplete or contains invalid metadata.`);
    }

    const verification = drama.verification;
    const hasSources = verification && hasValidSources(verification.sources);
    const isDemo = verification
      && drama.recordType === "fictional-demo"
      && isNonEmptyText(drama.fictionalDisclosure)
      && verification.status === "not-applicable"
      && verification.verifiedAt === null
      && hasSources
      && verification.sources.length === 0;
    const isReal = verification
      && drama.recordType === "real"
      && ["pending", "verified", "rejected"].includes(verification.status)
      && hasSources
      && (verification.status === "pending"
        ? verification.verifiedAt === null
        : isIsoDate(verification.verifiedAt) && verification.sources.length > 0);

    if (!isDemo && !isReal) {
      throw new Error(`Drama record ${index + 1} has an invalid verification status or missing sources.`);
    }
    ids.add(drama.id);
  });

  const demoCount = payload.dramas.filter((drama) => drama.recordType === "fictional-demo").length;
  const realCount = payload.dramas.length - demoCount;
  const expectedStatus = realCount === 0 ? "demo-only" : demoCount === 0 ? "real-only" : "mixed";
  if (payload.status !== expectedStatus) {
    throw new Error(`Dataset status must be "${expectedStatus}" for its record types.`);
  }
  return payload;
}

function addSelectOptions(select, options, firstLabel) {
  select.replaceChildren();
  const firstOption = document.createElement("option");
  firstOption.value = "";
  firstOption.textContent = firstLabel;
  select.append(firstOption);
  options.forEach((entry) => {
    const option = document.createElement("option");
    option.value = entry.value;
    option.textContent = entry.label;
    select.append(option);
  });
}

function createGenreTags(genres, className) {
  const list = document.createElement("div");
  list.className = className;
  genres.forEach((genre) => {
    const tag = document.createElement("span");
    tag.textContent = genre;
    list.append(tag);
  });
  return list;
}

function syncCatalogueFavoriteButton(button, drama, isDetailButton = false) {
  const isSaved = catalogueFavorites.has(drama.id);
  button.setAttribute("aria-pressed", String(isSaved));
  if (isDetailButton) {
    button.textContent = isSaved ? "♥ Saved to favorites" : "♡ Add to favorites";
    return;
  }

  button.title = isSaved ? `Remove ${getDramaTitle(drama)} from favorites` : `Add ${getDramaTitle(drama)} to favorites`;
  button.setAttribute("aria-label", button.title);
  button.replaceChildren();
  const heart = document.createElement("span");
  heart.setAttribute("aria-hidden", "true");
  heart.textContent = isSaved ? "♥" : "♡";
  button.append(heart);
}

function getDramaTitle(drama) {
  return drama.titles.original.text;
}

function getDramaCountryLabels(drama) {
  return drama.countryCodes.map((code) => catalogueCountryNames.get(code));
}

function getDramaGenreLabels(drama) {
  return drama.genres.map((id) => catalogueGenreNames.get(id).name);
}

function getBlClassificationLabel(drama) {
  return catalogueBlClassificationLabels.get(drama.blClassification);
}

function getVerificationLabel(drama) {
  if (drama.recordType === "fictional-demo") return "FICTIONAL DEMO";
  return drama.verification.status === "verified"
    ? "VERIFIED"
    : drama.verification.status === "pending" ? "PENDING REVIEW" : "REJECTED";
}

function appendCatalogueFact(label, value) {
  if (!value) return;
  const term = document.createElement("dt");
  term.textContent = label;
  const description = document.createElement("dd");
  if (typeof value === "string") {
    description.textContent = value;
  } else {
    description.append(value);
  }
  catalogueDialogFacts.append(term, description);
}

function addCatalogueSourceLinks(list, sources, getLabel) {
  list.replaceChildren();
  sources.forEach((source) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = getLabel(source);
    item.append(link);
    list.append(item);
  });
}

function saveCatalogueFavorites() {
  try {
    localStorage.setItem(catalogueFavoritesKey, JSON.stringify([...catalogueFavorites]));
    catalogueStorageError = "";
  } catch (error) {
    catalogueStorageError = "Favorites could not be saved in this browser. Check its storage settings and try again.";
  }
  updateCatalogueError();
  return !catalogueStorageError;
}

function toggleCatalogueFavorite(drama) {
  const wasSaved = catalogueFavorites.has(drama.id);
  if (wasSaved) {
    catalogueFavorites.delete(drama.id);
  } else {
    catalogueFavorites.add(drama.id);
  }

  if (!saveCatalogueFavorites()) {
    if (wasSaved) {
      catalogueFavorites.add(drama.id);
    } else {
      catalogueFavorites.delete(drama.id);
    }
    renderCatalogue();
    return;
  }

  renderCatalogue();
  if (currentCatalogueDramaId === drama.id) {
    syncCatalogueFavoriteButton(catalogueDetailFavorite, drama, true);
  }
}

function showCatalogueDrama(drama) {
  currentCatalogueDramaId = drama.id;
  const isDemo = drama.recordType === "fictional-demo";
  const countryLabels = getDramaCountryLabels(drama);
  catalogueDialogTitle.textContent = getDramaTitle(drama);
  catalogueDialogLabel.textContent = isDemo ? "FICTIONAL DEMONSTRATION RECORD" : `${getVerificationLabel(drama)} REAL-WORLD RECORD`;
  catalogueDialogMeta.textContent = `${isDemo ? "Sample country tags" : "Production countries"}: ${countryLabels.join(", ")}`;
  catalogueDialogDescription.textContent = drama.synopsis;
  const genreTags = createGenreTags(getDramaGenreLabels(drama), "catalogue-detail-genres");
  catalogueDialogGenres.replaceChildren(...genreTags.childNodes);
  catalogueDialogFacts.replaceChildren();
  const alternateTitles = drama.titles.alternate.map((title) => title.text).join(", ");
  const releaseDates = [drama.releaseDates.start, drama.releaseDates.end].filter(Boolean).join(" – ");
  const cast = drama.cast.map((person) => {
    const credit = [person.name, person.character ? `as ${person.character}` : "", person.role || ""].filter(Boolean);
    return credit.join(" · ");
  }).join(", ");
  const companies = drama.productionCompanies.map((company) => company.name).join(", ");
  const externalIds = drama.externalIds.map((entry) => `${entry.provider}: ${entry.id}`).join(", ");
  appendCatalogueFact("BL classification", getBlClassificationLabel(drama));
  appendCatalogueFact("Alternate titles", alternateTitles);
  appendCatalogueFact("Airing status", drama.airingStatus);
  appendCatalogueFact("Release dates", releaseDates);
  appendCatalogueFact("Episodes", drama.episodeCount === null ? "" : String(drama.episodeCount));
  appendCatalogueFact("Cast", cast);
  appendCatalogueFact("Production companies", companies);
  appendCatalogueFact("External IDs", externalIds);
  if (drama.poster.url && drama.poster.imageCredit) {
    const imageCreditLink = document.createElement("a");
    imageCreditLink.href = drama.poster.imageCredit.sourceUrl;
    imageCreditLink.target = "_blank";
    imageCreditLink.rel = "noopener noreferrer";
    imageCreditLink.textContent = drama.poster.imageCredit.attribution;
    appendCatalogueFact("Image credit", imageCreditLink);
    appendCatalogueFact("Image license", drama.poster.imageCredit.license);
  }
  catalogueDialogNote.textContent = isDemo
    ? drama.fictionalDisclosure
    : `Verification: ${drama.verification.status}. Data provider: ${drama.dataProvider}. Last updated: ${drama.lastUpdated || "not recorded"}. Verification date: ${drama.verification.verifiedAt || "pending"}.`;
  const sources = drama.verification.sources;
  catalogueSourcesHeading.hidden = sources.length === 0;
  catalogueDialogSources.hidden = sources.length === 0;
  addCatalogueSourceLinks(catalogueDialogSources, sources, (source) => source.label);
  const viewingLinks = drama.officialViewingLinks;
  catalogueViewingHeading.hidden = viewingLinks.length === 0;
  catalogueDialogViewingLinks.hidden = viewingLinks.length === 0;
  addCatalogueSourceLinks(catalogueDialogViewingLinks, viewingLinks, (link) => {
    const regions = (link.availableInCountries || []).map((code) => catalogueCountryNames.get(code));
    return regions.length ? `${link.platform} · ${regions.join(", ")}` : link.platform;
  });
  syncCatalogueFavoriteButton(catalogueDetailFavorite, drama, true);
  catalogueDialog.showModal();
}

async function openCatalogueDrama(drama) {
  let detail = drama;
  if (catalogueDataSource === "api") {
    let detailRequest = catalogueDetailCache.get(drama.id);
    if (!detailRequest) {
      detailRequest = fetchCatalogueFile(`/api/v1/dramas/${encodeURIComponent(drama.id)}`)
        .then((record) => {
          if (!record || record.id !== drama.id) {
            throw new Error("The API returned a different drama record.");
          }
          const recordStatus = record.recordType === "fictional-demo" ? "demo-only" : "real-only";
          validateCatalogue({
            schemaVersion: 3,
            status: recordStatus,
            notice: "API drama detail",
            dramas: [record]
          }, catalogueCountryNames, catalogueGenreNames);
          return record;
        });
      catalogueDetailCache.set(drama.id, detailRequest);
    }

    try {
      detail = await detailRequest;
    } catch (error) {
      catalogueDetailCache.delete(drama.id);
      catalogueLoadWarning = `Drama details could not be loaded from the API (${error.message}). Showing the catalogue copy instead.`;
      updateCatalogueError();
    }
  }
  showCatalogueDrama(detail);
}

function createCatalogueCard(drama) {
  const article = document.createElement("article");
  article.className = "catalogue-card";

  const artwork = document.createElement("div");
  artwork.className = `catalogue-art art-${drama.artworkTheme}`;
  artwork.setAttribute("aria-hidden", "true");
  const artworkMark = document.createElement("span");
  artworkMark.textContent = "✧";
  artwork.append(artworkMark);
  const classification = document.createElement("span");
  const recordLabel = getVerificationLabel(drama);
  classification.className = `catalogue-badge ${drama.recordType === "fictional-demo" ? "demo-badge" : `${drama.verification.status}-badge`}`;
  classification.textContent = recordLabel;
  artwork.append(classification);

  const content = document.createElement("div");
  content.className = "catalogue-card-content";
  const topLine = document.createElement("div");
  topLine.className = "catalogue-card-topline";
  const sampleTag = document.createElement("span");
  sampleTag.className = "catalogue-country";
  const isDemo = drama.recordType === "fictional-demo";
  sampleTag.textContent = `${isDemo ? "Sample country tags" : "Production countries"} · ${getDramaCountryLabels(drama).join(", ")}`;
  const favoriteButton = document.createElement("button");
  favoriteButton.className = "catalogue-favorite";
  favoriteButton.type = "button";
  syncCatalogueFavoriteButton(favoriteButton, drama);
  favoriteButton.addEventListener("click", () => toggleCatalogueFavorite(drama));
  topLine.append(sampleTag, favoriteButton);

  const title = document.createElement("h3");
  const openButton = document.createElement("button");
  openButton.className = "catalogue-open";
  openButton.type = "button";
  openButton.textContent = getDramaTitle(drama);
  openButton.setAttribute("aria-label", `View details for ${getDramaTitle(drama)}`);
  openButton.addEventListener("click", () => openCatalogueDrama(drama));
  title.append(openButton);

  const synopsis = document.createElement("p");
  synopsis.className = "catalogue-synopsis";
  synopsis.textContent = drama.synopsis;
  const genres = createGenreTags(getDramaGenreLabels(drama), "catalogue-genres");
  const details = document.createElement("button");
  details.className = "catalogue-details text-link";
  details.type = "button";
  details.textContent = "View details →";
  details.addEventListener("click", () => openCatalogueDrama(drama));

  content.append(topLine, title, synopsis, genres, details);
  article.append(artwork, content);
  return article;
}

function renderCatalogue() {
  const query = catalogueSearch.value.trim().toLocaleLowerCase();
  const selectedCountry = catalogueCountry.value;
  const selectedGenre = catalogueGenre.value;
  const matches = catalogueDramas.filter((drama) => {
    const alternateTitles = drama.titles.alternate.map((title) => title.text).join(" ");
    const castNames = drama.cast.map((person) => person.name).join(" ");
    const companies = drama.productionCompanies.map((company) => company.name).join(" ");
    const searchableText = `${getDramaTitle(drama)} ${alternateTitles} ${getDramaCountryLabels(drama).join(" ")} ${drama.countryCodes.join(" ")} ${getDramaGenreLabels(drama).join(" ")} ${getBlClassificationLabel(drama)} ${drama.synopsis} ${castNames} ${companies}`.toLocaleLowerCase();
    return (!query || searchableText.includes(query))
      && (!selectedCountry || drama.countryCodes.includes(selectedCountry))
      && (!selectedGenre || drama.genres.includes(selectedGenre))
      && (!catalogueFavoritesOnly || catalogueFavorites.has(drama.id));
  });

  matches.sort((first, second) => {
    if (catalogueSort.value === "country") {
      return catalogueTextOrder.compare(getDramaCountryLabels(first).join(", "), getDramaCountryLabels(second).join(", "))
        || catalogueTextOrder.compare(getDramaTitle(first), getDramaTitle(second));
    }
    if (catalogueSort.value === "genre") {
      return catalogueTextOrder.compare(getDramaGenreLabels(first)[0], getDramaGenreLabels(second)[0])
        || catalogueTextOrder.compare(getDramaTitle(first), getDramaTitle(second));
    }
    return catalogueTextOrder.compare(getDramaTitle(first), getDramaTitle(second));
  });

  catalogueGrid.replaceChildren(...matches.map(createCatalogueCard));
  catalogueGrid.setAttribute("aria-busy", "false");
  catalogueEmpty.textContent = catalogueFavoritesOnly && catalogueFavorites.size === 0
    ? "No favorites saved yet. Save a drama with the heart button to find it here."
    : "No catalogue records match these filters.";
  catalogueEmpty.hidden = matches.length > 0;
  catalogueFavoritesButton.setAttribute("aria-pressed", String(catalogueFavoritesOnly));
  catalogueFavoritesButton.textContent = catalogueFavoritesOnly ? "♥ Showing favorites" : "♡ Favorites only";
  catalogueStatus.textContent = `Showing ${matches.length} of ${catalogueDramas.length} local drama records.`;
}

function selectCatalogueCountry(countryCode) {
  const hasCountry = [...catalogueCountry.options].some((option) => option.value === countryCode);
  if (!hasCountry) {
    showToast("The catalogue is still loading. Please try again in a moment.");
    return;
  }

  catalogueSearch.value = "";
  catalogueCountry.value = countryCode;
  catalogueGenre.value = "";
  catalogueFavoritesOnly = false;
  otherCountrySelect.value = "";
  renderCatalogue();
  scrollToElement(document.querySelector("#catalogue"));
}

async function fetchCatalogueFile(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} returned HTTP ${response.status}.`);
  }
  return response.json();
}

function validateCatalogueApiPage(payload, expectedPage) {
  const pagination = payload && payload.pagination;
  if (!payload || payload.schemaVersion !== 3 || !isNonEmptyText(payload.notice)
    || !["demo-only", "real-only", "mixed"].includes(payload.status)
    || !pagination
    || pagination.page !== expectedPage
    || pagination.limit !== catalogueApiPageSize
    || !Number.isSafeInteger(pagination.totalRecords)
    || pagination.totalRecords < 0
    || !Number.isSafeInteger(pagination.totalPages)
    || pagination.totalPages !== Math.ceil(pagination.totalRecords / catalogueApiPageSize)
    || !Array.isArray(payload.dramas)) {
    throw new Error(`The API returned invalid catalogue pagination for page ${expectedPage}.`);
  }

  const expectedRecords = Math.max(0, Math.min(
    catalogueApiPageSize,
    pagination.totalRecords - ((expectedPage - 1) * catalogueApiPageSize)
  ));
  if (payload.dramas.length !== expectedRecords
    || pagination.hasPrevious !== (expectedPage > 1)
    || pagination.hasNext !== (expectedPage < pagination.totalPages)) {
    throw new Error(`The API returned an incomplete catalogue page ${expectedPage}.`);
  }
  return pagination;
}

async function fetchCatalogueApiData() {
  const listUrl = (page) => {
    const parameters = new URLSearchParams({
      page: String(page),
      limit: String(catalogueApiPageSize)
    });
    return `/api/v1/dramas?${parameters.toString()}`;
  };
  const [firstPage, countryPayload, genrePayload] = await Promise.all([
    fetchCatalogueFile(listUrl(1)),
    fetchCatalogueFile("/api/v1/countries"),
    fetchCatalogueFile("/api/v1/genres")
  ]);
  const firstPagination = validateCatalogueApiPage(firstPage, 1);
  if (firstPagination.totalPages > catalogueApiMaxPages) {
    throw new Error(`The API catalogue exceeds the ${catalogueApiMaxPages}-page client limit.`);
  }
  if (!countryPayload || !Array.isArray(countryPayload.countries)
    || countryPayload.totalRecords !== countryPayload.countries.length
    || !genrePayload || !Array.isArray(genrePayload.genres)
    || genrePayload.totalRecords !== genrePayload.genres.length) {
    throw new Error("The API returned incomplete country or genre reference data.");
  }

  const countryData = {
    schemaVersion: 1,
    codeSystem: "ISO 3166-1 alpha-2",
    countries: countryPayload.countries
  };
  const genreData = {
    schemaVersion: 1,
    genres: genrePayload.genres
  };
  const dramas = [...firstPage.dramas];

  for (let firstPageInBatch = 2; firstPageInBatch <= firstPagination.totalPages; firstPageInBatch += 10) {
    const lastPageInBatch = Math.min(firstPageInBatch + 9, firstPagination.totalPages);
    const pages = await Promise.all(Array.from(
      { length: lastPageInBatch - firstPageInBatch + 1 },
      (_unused, index) => {
        const pageNumber = firstPageInBatch + index;
        return fetchCatalogueFile(listUrl(pageNumber)).then((payload) => {
          const pagination = validateCatalogueApiPage(payload, pageNumber);
          if (pagination.totalRecords !== firstPagination.totalRecords
            || payload.status !== firstPage.status
            || payload.notice !== firstPage.notice) {
            throw new Error("The API catalogue changed while its pages were loading.");
          }
          return payload.dramas;
        });
      }
    ));
    pages.forEach((pageDramas) => dramas.push(...pageDramas));
  }

  if (dramas.length !== firstPagination.totalRecords
    || new Set(dramas.map((drama) => drama.id)).size !== dramas.length) {
    throw new Error("The API catalogue pages contain missing or duplicate drama records.");
  }

  return {
    dataset: {
      schemaVersion: firstPage.schemaVersion,
      status: firstPage.status,
      notice: firstPage.notice,
      dramas
    },
    countryData,
    genreData
  };
}

async function performCatalogueLoad() {
  catalogueLoadError = "";
  catalogueLoadWarning = "";
  catalogueGrid.setAttribute("aria-busy", "true");
  catalogueStatus.textContent = "Loading local drama records…";
  catalogueRetry.hidden = true;
  catalogueDetailCache.clear();
  updateCatalogueError();

  try {
    let catalogueData;
    try {
      catalogueData = await fetchCatalogueApiData();
      catalogueDataSource = "api";
    } catch (apiError) {
      catalogueDataSource = "json";
      catalogueLoadWarning = `Catalogue API unavailable or incomplete (${apiError.message}). Showing the bundled JSON fallback.`;
      catalogueData = await Promise.all([
        fetchCatalogueFile("data/dramas.json"),
        fetchCatalogueFile("data/countries.json"),
        fetchCatalogueFile("data/genres.json")
      ]).then(([dataset, countryData, genreData]) => ({ dataset, countryData, genreData }));
    }

    const { dataset, countryData, genreData } = catalogueData;
    const countries = validateCountries(countryData);
    const genres = validateGenres(genreData);
    validateCatalogue(dataset, countries, genres);
    catalogueDramas = dataset.dramas;
    catalogueCountryNames = countries;
    catalogueGenreNames = genres;
    const demoCount = catalogueDramas.filter((drama) => drama.recordType === "fictional-demo").length;
    const realCount = catalogueDramas.length - demoCount;
    const verifiedCount = catalogueDramas.filter((drama) => drama.verification.status === "verified").length;
    const pendingCount = catalogueDramas.filter((drama) => drama.verification.status === "pending").length;
    const rejectedCount = catalogueDramas.filter((drama) => drama.verification.status === "rejected").length;
    const sourceLabel = catalogueDataSource === "api" ? "Backend API" : "bundled JSON fallback";
    catalogueNotice.textContent = `${dataset.notice} Current records: ${demoCount} fictional demos, ${realCount} real (${verifiedCount} verified, ${pendingCount} pending, ${rejectedCount} rejected). Source: ${sourceLabel}.`;
    addSelectOptions(catalogueCountry, [...countries.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((first, second) => catalogueTextOrder.compare(first.label, second.label)), "All countries");
    const featuredCountryCodes = new Set(["TH", "KR", "JP", "CN", "TW"]);
    addSelectOptions(otherCountrySelect, [...countries.entries()]
      .filter(([code]) => !featuredCountryCodes.has(code))
      .map(([value, label]) => ({ value, label }))
      .sort((first, second) => catalogueTextOrder.compare(first.label, second.label)), "Choose another country…");
    addSelectOptions(catalogueGenre, [...genres.entries()]
      .map(([value, genre]) => ({ value, label: genre.name }))
      .sort((first, second) => catalogueTextOrder.compare(first.label, second.label)), "All genres");
    catalogueFilters.disabled = false;
    catalogueLoadError = "";
    updateCatalogueError();
    renderCatalogue();
  } catch (error) {
    catalogueLoadError = `The catalogue could not load (${error.message}). Run this site through a local web server; browsers block JSON requests from file:// pages.`;
    catalogueGrid.setAttribute("aria-busy", "false");
    catalogueStatus.textContent = "Catalogue unavailable.";
    catalogueRetry.hidden = false;
    updateCatalogueError();
    console.error("Could not load the local drama catalogue:", error);
  }
}

async function loadCatalogue() {
  if (catalogueLoadPromise) {
    return catalogueLoadPromise;
  }
  catalogueLoadPromise = performCatalogueLoad();
  try {
    await catalogueLoadPromise;
  } finally {
    catalogueLoadPromise = null;
  }
}

document.querySelectorAll(".country-discovery-card, .country-star").forEach((button) => {
  button.addEventListener("click", () => selectCatalogueCountry(button.dataset.countryCode));
});
otherCountrySelect.addEventListener("change", () => {
  if (otherCountrySelect.value) selectCatalogueCountry(otherCountrySelect.value);
});

catalogueSearch.addEventListener("input", renderCatalogue);
[catalogueCountry, catalogueGenre, catalogueSort].forEach((select) => select.addEventListener("change", renderCatalogue));
catalogueFavoritesButton.addEventListener("click", () => {
  catalogueFavoritesOnly = !catalogueFavoritesOnly;
  renderCatalogue();
});
catalogueRetry.addEventListener("click", loadCatalogue);
catalogueDetailFavorite.addEventListener("click", () => {
  const drama = catalogueDramas.find((entry) => entry.id === currentCatalogueDramaId);
  if (drama) toggleCatalogueFavorite(drama);
});
catalogueDialog.querySelector(".dialog-close").addEventListener("click", () => catalogueDialog.close());
catalogueDialog.addEventListener("click", (event) => {
  if (event.target === catalogueDialog) catalogueDialog.close();
});
loadCatalogue();

const quizQuestions = [
  {
    prompt: "Pick your perfect scene.",
    options: [
      { text: "Sharing an umbrella in the rain", result: "You’re a soft slow-burn romantic. Look for stories with tender little gestures." },
      { text: "A chaotic first meeting", result: "You’re a meet-cute magnet. Your next favorite is probably funny, warm, and a little messy." },
      { text: "A quiet talk under the stars", result: "You’re a feelings-first dreamer. Give a thoughtful, heartfelt drama a chance." }
    ]
  },
  {
    prompt: "Choose your ideal weekend.",
    options: [
      { text: "A cozy cafe and a long conversation", result: "You’re a comfort-story seeker. Find a gentle romance with found-family energy." },
      { text: "A spontaneous road trip", result: "You’re here for adventure and chemistry. Try a coming-of-age journey with a big heart." },
      { text: "A movie night with someone special", result: "You love a little domestic magic. A sweet roommates-to-something-more tale awaits." }
    ]
  },
  {
    prompt: "What makes you catch feelings?",
    options: [
      { text: "They remember the tiny things", result: "You’re a quiet-devotion fan. Your perfect story is full of small acts of care." },
      { text: "They challenge me to be braver", result: "You’re a growth-and-grit romantic. Look for rivals who become each other’s safe place." },
      { text: "We can laugh at absolutely anything", result: "You’re a joy-chaser. A playful comedy with a sincere center is your match." }
    ]
  }
];
let quizQuestionIndex = 0;
const quizDialog = document.querySelector("#quiz-dialog");
const quizQuestion = document.querySelector("#quiz-question");
const quizOptions = document.querySelector("#quiz-options");
const quizResult = document.querySelector("#quiz-result");
const quizAgain = document.querySelector(".quiz-again");

function renderQuizQuestion() {
  const question = quizQuestions[quizQuestionIndex];
  quizQuestion.textContent = question.prompt;
  quizResult.textContent = "";
  quizAgain.hidden = true;
  quizOptions.replaceChildren();
  question.options.forEach((option) => {
    const button = document.createElement("button");
    button.className = "quiz-option";
    button.type = "button";
    button.textContent = option.text;
    button.addEventListener("click", () => {
      quizResult.textContent = option.result;
      quizOptions.querySelectorAll("button").forEach((choice) => { choice.disabled = true; });
      quizAgain.hidden = false;
    });
    quizOptions.append(button);
  });
}

document.querySelector(".quiz-start").addEventListener("click", () => {
  quizQuestionIndex = Math.floor(Math.random() * quizQuestions.length);
  renderQuizQuestion();
  quizDialog.showModal();
});
quizAgain.addEventListener("click", () => {
  quizQuestionIndex = (quizQuestionIndex + 1) % quizQuestions.length;
  renderQuizQuestion();
});
quizDialog.querySelector(".quiz-close").addEventListener("click", () => quizDialog.close());
quizDialog.addEventListener("click", (event) => {
  if (event.target === quizDialog) quizDialog.close();
});

const memoryBoard = document.querySelector("#memory-board");
const memoryGrid = document.querySelector("#memory-grid");
const memoryMessage = document.querySelector("#memory-message");
let flippedTiles = [];
let matchedPairs = 0;
let lockBoard = false;
let flipTimer;
const memorySymbols = ["♡", "✦", "☾"];

function startMemoryGame() {
  window.clearTimeout(flipTimer);
  flippedTiles = [];
  matchedPairs = 0;
  lockBoard = false;
  memoryMessage.textContent = "Find the matching symbols!";
  const symbols = [...memorySymbols, ...memorySymbols].sort(() => Math.random() - 0.5);
  memoryGrid.replaceChildren();
  symbols.forEach((symbol, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "memory-tile";
    button.textContent = "?";
    button.setAttribute("aria-label", `Hidden card ${index + 1}`);
    button.dataset.symbol = symbol;
    button.addEventListener("click", () => flipMemoryTile(button));
    memoryGrid.append(button);
  });
}

function flipMemoryTile(tile) {
  if (lockBoard || tile.disabled || tile.classList.contains("revealed")) return;
  tile.classList.add("revealed");
  tile.textContent = tile.dataset.symbol;
  tile.setAttribute("aria-label", `Card ${tile.dataset.symbol}`);
  flippedTiles.push(tile);
  if (flippedTiles.length !== 2) return;

  const [first, second] = flippedTiles;
  if (first.dataset.symbol === second.dataset.symbol) {
    first.classList.add("matched");
    second.classList.add("matched");
    first.disabled = true;
    second.disabled = true;
    matchedPairs += 1;
    flippedTiles = [];
    if (matchedPairs === memorySymbols.length) memoryMessage.textContent = "All matched! You found your star pair ✨";
    return;
  }

  lockBoard = true;
  memoryMessage.textContent = "Not quite—try another pair.";
  flipTimer = window.setTimeout(() => {
    [first, second].forEach((card) => {
      card.classList.remove("revealed");
      card.textContent = "?";
      card.setAttribute("aria-label", "Hidden matching card");
    });
    flippedTiles = [];
    lockBoard = false;
    memoryMessage.textContent = "Find the matching symbols!";
  }, 800);
}

document.querySelector(".memory-start").addEventListener("click", () => {
  memoryBoard.hidden = false;
  startMemoryGame();
  scrollToElement(memoryBoard, "nearest");
});
document.querySelector(".memory-reset").addEventListener("click", startMemoryGame);

document.querySelectorAll(".couple-card").forEach((card) => {
  card.addEventListener("click", () => {
    const isSaved = card.classList.toggle("is-saved");
    card.setAttribute("aria-pressed", String(isSaved));
    const label = card.querySelector(".couple-save small");
    label.textContent = isSaved ? "Saved to your favorites" : "Save duo";
  });
});

document.querySelector("#signup-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const emailInput = document.querySelector("#email");
  const message = document.querySelector("#form-message");
  if (!emailInput.checkValidity()) {
    emailInput.reportValidity();
    return;
  }
  message.textContent = "Thanks for stopping by! This demo does not send or store your email.";
  event.currentTarget.reset();
});
