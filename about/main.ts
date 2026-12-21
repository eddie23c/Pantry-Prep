// Landing page: bundles the brand fonts and styles. No tracking, no cookies.
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/manrope";
import "./about.css";

const year = document.getElementById("year");
if (year) year.textContent = String(new Date().getFullYear());
