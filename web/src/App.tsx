import { useEffect, useState, useSyncExternalStore } from "react";
import { useKey } from "./ai/key";
import { getCooldown } from "./api";
import { startCooldown } from "./cooldown";
import { useRoute } from "./router";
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
  const [page, a, b, c, ...rest] = route;

  useEffect(() => {
    scrollTo(0, 0);
  }, [route.join("/")]);

  // The server's cooldown wins if it is longer than ours; if it is asleep, ours stands.
  useEffect(() => {
    getCooldown().then(({ seconds }) => seconds > 0 && startCooldown(seconds), () => {});
  }, []);

  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>
        Skip to content
      </a>
      <header>
        <a className="brand" href="#/">
          know<b>your</b>code
        </a>
        <button onClick={() => setSettings(true)} aria-haspopup="dialog">
          {key ? "AI key ●" : "AI key"}
        </button>
      </header>
      {!online && <p className="offline" role="status">You are offline. Anything already loaded still works.</p>}
      <main id="main" tabIndex={-1}>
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
