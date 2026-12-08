const profileName = document.querySelector(".profile-name");
const profileAvatar = document.getElementById("profile-toggle");
const profileRank = document.querySelector(".profile-rank");
const profileExp = document.querySelector(".profile-exp");
const profileNextRank = document.querySelector(".profile-next-rank");
const backgroundItems = document.querySelector(".inventory-background-items");
const backgroundCategory = document.querySelector(".inventory-background-category");

const activeBackgroundStorageKey = "simple-ki-active-background";
let userProfile;
let statsConfig;

function normalizedName(value) {
	return String(value || "").trim().toLocaleLowerCase("de");
}

function calculateRank(exp, ranks) {
	const orderedRanks = [...ranks].sort((first, second) => first.ab - second.ab);
	const currentRank = [...orderedRanks].reverse().find((rank) => exp >= rank.ab) || orderedRanks[0];
	const nextRank = orderedRanks.find((rank) => rank.ab > exp) || null;

	return {
		current: currentRank,
		next: nextRank,
		expToNext: nextRank ? nextRank.ab - exp : 0,
	};
}

function renderProfile(profile) {
	userProfile = profile;
	const exp = Math.max(0, Number(profile.exp) || 0);
	const rank = calculateRank(exp, statsConfig.ranks || []);
	const username = profile.username || "Username";
	profileName.textContent = username;
	profileAvatar.textContent = Array.from(username.trim())[0]?.toLocaleUpperCase("de-DE") || "?";
	profileRank.textContent = rank.current?.name || "Ohne Rang";
	profileExp.textContent = `${exp.toLocaleString("de-DE")} EXP`;
	profileNextRank.textContent = rank.next
		? `${rank.expToNext.toLocaleString("de-DE")} bis Rang ${rank.next.name}`
		: "Höchster Rang erreicht";
}

window.refreshProfileStats = async () => {
	if (!statsConfig) return;
	const response = await fetch("/api/profile");
	if (!response.ok) throw new Error("Profil konnte nicht aktualisiert werden.");
	renderProfile(await response.json());
};

function applyBackground(background) {
	if (!background?.bodyId) return;
	document.body.id = background.bodyId;
	localStorage.setItem(activeBackgroundStorageKey, background.name);
}

function renderBackgrounds(stats) {
	const catalog = stats.items?.background || [];
	const unlocked = userProfile.inventory?.backgrounds?.unlocked || [];
	const unlockedNames = new Set(unlocked.map(normalizedName));
	const ownedBackgrounds = catalog.filter((item) =>
		unlockedNames.has(normalizedName(item.name)) || unlockedNames.has(normalizedName(item.label)),
	);
	const savedActiveName = localStorage.getItem(activeBackgroundStorageKey);
	const activeName = savedActiveName || userProfile.inventory?.backgrounds?.active;

	backgroundItems.replaceChildren();
	ownedBackgrounds.forEach((item) => {
		const option = document.createElement("button");
		option.type = "button";
		option.className = "inventory-theme-option";
		option.textContent = item.label || item.name;
		option.dataset.itemName = item.name;
		option.setAttribute("aria-pressed", String(normalizedName(item.name) === normalizedName(activeName)));
		option.addEventListener("click", () => {
			applyBackground(item);
			backgroundItems.querySelectorAll(".inventory-theme-option").forEach((button) => {
				button.setAttribute("aria-pressed", String(button === option));
			});
		});
		backgroundItems.appendChild(option);
	});

	if (ownedBackgrounds.length === 0) {
		backgroundCategory.hidden = true;
	}

	const activeBackground = ownedBackgrounds.find((item) =>
		normalizedName(item.name) === normalizedName(activeName) || normalizedName(item.label) === normalizedName(activeName),
	);
	if (activeBackground) applyBackground(activeBackground);
}

async function loadStatsPage() {
	try {
		const [statsResponse, userResponse] = await Promise.all([
			fetch("/api/stats"),
			fetch("/api/profile"),
		]);
		if (!statsResponse.ok || !userResponse.ok) {
			throw new Error("Statistikdateien konnten nicht geladen werden.");
		}

		const [stats, profile] = await Promise.all([statsResponse.json(), userResponse.json()]);
		statsConfig = stats;
		renderProfile(profile);

		renderBackgrounds(stats);
	} catch (error) {
		console.error("Statistiken konnten nicht geladen werden:", error);
	}
}

window.profileStatsReady = loadStatsPage();
