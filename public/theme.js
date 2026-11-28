// Apply the saved appearance before the page renders.
try {
	const theme = localStorage.getItem("oj.theme");
	if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {
	// CSS follows the system when storage is unavailable.
}
