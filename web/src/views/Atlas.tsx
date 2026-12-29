import { useMemo, useState } from "react";
import { chart } from "../country";
import { poster } from "../poster";
import { resultHref } from "../router";
import { useGotIt } from "../store";
import type { RepoRef, Result } from "../types";
import { CopyButton, Failure } from "../ui";
import { Stamps } from "./Stamps";

function save(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}

/** The picture is drawn and saved in the browser; nothing is uploaded or published. */
function savePng(svg: string, name: string): Promise<void> {
  return new Promise((done, fail) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 2400;
      canvas.height = 1800;
      canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
      save(canvas.toDataURL("image/png"), name);
      done();
    };
    image.onerror = () => fail(new Error("Could not draw the picture."));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

export function Atlas({ result, repo }: { result: Result; repo: RepoRef }) {
  const got = useGotIt(`${repo.owner}/${repo.repo}`);
  const [error, setError] = useState("");
  const country = useMemo(() => chart(result), [result]);
  const must = new Set(result.cards.flatMap((c) => c.paths));
  const visited = new Set(result.cards.filter((c) => got.has(`${c.id}:${c.hash}`)).flatMap((c) => c.paths));
  const svg = poster(country, visited, must, repo.repo);
  const picture = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const link = `${location.origin}${location.pathname}${resultHref(repo, "atlas")}`;

  return (
    <>
      <p className="muted">
        A picture of this country to keep or send. It shows folder and file names and your visit progress, never code.
      </p>
      <img className="poster" src={picture} alt={`Map of ${repo.repo}: ${country.territories.length} territories`} />
      <div className="row">
        <button className="primary" onClick={() => savePng(svg, `${repo.repo}-atlas.png`).catch((e: Error) => setError(e.message))}>
          Download picture
        </button>
        <button onClick={() => save(URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), `${repo.repo}-atlas.svg`)}>
          Download SVG
        </button>
        <CopyButton text={link} label="Copy link" />
      </div>
      <p className="muted">Stamps are kept in this browser, so someone opening your link sees their own.</p>
      {error && <Failure message={error} />}
      <Stamps result={result} repo={repo} visited={visited} />
    </>
  );
}
