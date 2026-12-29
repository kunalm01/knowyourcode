import { useEffect, useState, useSyncExternalStore } from "react";
import { useKey } from "./ai/key";
import { getCooldown } from "./api";
import { startCooldown } from "./cooldown";
import { useRoute } from "./router";
import { currentTheme, toggleTheme } from "./theme";
import { transition } from "./motion";
import { Progress } from "./views/Progress";
import { ResultView } from "./views/Result";
import { Settings } from "./views/Settings";
import { Start } from "./views/Start";

function useOnline() {
  return useSyncExternalStore(
    (l) => {
      addEventListener("online", l);
      addEventListener("offline", l);
      return () => {
        removeEventListener("online", l);
        removeEventListener("offline", l);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

export function App() {
  const route = useRoute();
  const [settings, setSettings] = useState(false);
  const key = useKey();
  const online = useOnline();
  const [theme, setTheme] = useState(currentTheme);
  useEffect(() => {
    const open = () => setSettings(true);
    addEventListener("kyc:settings", open);
    return () => removeEventListener("kyc:settings", open);
  }, []);
  useEffect(() => {
    const system = typeof matchMedia !== "undefined" ? matchMedia("(prefers-color-scheme: dark)") : null;
    const follow = () => setTheme(currentTheme());
    system?.addEventListener("change", follow);
    return () => system?.removeEventListener("change", follow);
  }, []);
  const [page, a, b, c, ...rest] = route;

  useEffect(() => {
    scrollTo({ top: 0, behavior: "instant" });
  }, [page, a, b, c, rest[0], rest[0] === "card" ? rest[1] : ""]);

  // The server's cooldown wins if it is longer than ours; if it is asleep, ours stands.
  useEffect(() => {
    getCooldown().then(({ seconds }) => seconds > 0 && startCooldown(seconds), () => {});
  }, []);

  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>
        Skip to content
      </a>
      <div className="scrollbar" aria-hidden="true" />
      <header className="masthead">
        <a className="brand" href="#/">
          <img src="./favicon.svg" alt="" width="26" height="26" />
          <span>know<b>your</b>code</span>
        </a>
        <span className="row">
          <button className="icon" onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              document.documentElement.style.setProperty("--x", `${box.left + box.width / 2}px`);
              document.documentElement.style.setProperty("--y", `${box.top + box.height / 2}px`);
              transition(() => setTheme(toggleTheme()), "theme");
            }} aria-label={theme === "dark" ? "Switch to day chart" : "Switch to night chart"}>
            {theme === "dark" ? "☀" : "☾"}
          </button>
          <button onClick={() => setSettings(true)} aria-haspopup="dialog">
            {key ? "AI key ●" : "AI key"}
          </button>
        </span>
      </header>
      {!online && <p className="offline" role="status">You are offline. Anything already loaded still works.</p>}
      <main id="main" tabIndex={-1} className={page ? undefined : "wide"}>
        {page === "job" && a ? (
          <Progress key={a} id={a} />
        ) : page === "r" && c ? (
          <ResultView key={`${a}/${b}/${c}`} refr={{ owner: a, repo: b, sha: c }} rest={rest} />
        ) : page ? (
          <p>There is no page here. <a href="#/">Go to the start</a></p>
        ) : (
          <Start />
        )}
      </main>
      <Settings open={settings} onClose={() => setSettings(false)} />
    </>
  );
}
