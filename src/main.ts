import { createApp } from "vue";
import { RouterView } from "vue-router";
import { followLink, router, submitSearch } from "./router.ts";
import "./assets/main.css";

const root = document.getElementById("app")!;
root.addEventListener("click", followLink);
root.addEventListener("submit", submitSearch);
createApp(RouterView).use(router).mount(root);
