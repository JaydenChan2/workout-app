import type { StaticImageData } from "next/image";
import log from "./log.jpg";
import muscles from "./muscles.jpg";
import today from "./today.jpg";

const DEMO = "https://www.youtube.com/watch?v=9DSXm5MzP88";

/** What the app looks like, beside the login form. Computers only, so phones never download it. */
export function Showcase() {
  return (
    <aside
      aria-label="About the app"
      className="sheen relative m-4 ml-0 hidden overflow-hidden rounded-3xl shadow-[inset_0_0_0_1px_rgb(255_255_255/0.07)] lg:block"
    >
      <div className="relative z-10 p-12 xl:p-14">
        <p className="title text-5xl xl:text-6xl">
          Two taps a set.
          <br />
          No signal needed.
        </p>
        <p className="mt-3 max-w-md text-lg text-muted">
          See what to lift next, log it, and watch your progress build.
        </p>
        <a
          href={DEMO}
          target="_blank"
          rel="noreferrer"
          className="quiet mt-6 inline-flex min-h-12 items-center rounded-xl px-5 font-semibold"
        >
          Watch the demo
        </a>
      </div>
      <div className="absolute inset-x-0 top-[21rem] flex justify-center xl:top-[23rem]">
        <Phone src={today} alt="" className="translate-x-[22%] translate-y-20 -rotate-8" />
        <Phone
          src={muscles}
          alt="The app's muscle map, showing what was trained"
          className="z-10"
        />
        <Phone src={log} alt="" className="-translate-x-[22%] translate-y-20 rotate-8" />
      </div>
    </aside>
  );
}

function Phone({ src, alt, className }: { src: StaticImageData; alt: string; className: string }) {
  return (
    <div
      className={`w-[33%] max-w-76 shrink-0 overflow-hidden rounded-[2.5rem] border-8 border-[#1d1d20] bg-bg shadow-[0_0_0_1.5px_#55555d,0_2rem_4rem_rgb(0_0_0/0.8)] ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- already the right size, and lazy so phones skip it */}
      <img src={src.src} width={src.width} height={src.height} alt={alt} loading="lazy" className="w-full" />
    </div>
  );
}
