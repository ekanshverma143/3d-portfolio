import type { Metadata } from "next";
import { Container, PageHeader } from "@/components/ui";
import { site } from "@/content/site";

export const metadata: Metadata = {
  title: "Privacy",
  description: "How ekanshverma.site handles visitor data and the YouTube and Instagram connections used to publish videos.",
  alternates: { canonical: "/privacy" },
};

const h2 = "mt-12 text-xl font-medium tracking-tight";
const p = "mt-3 leading-[1.8] text-[#c9c7c2]";

export default function PrivacyPage() {
  return (
    <>
      <PageHeader eyebrow="Privacy" title="Privacy policy" intro="Short version: no tracking cookies, no ads, no selling data. Last updated 3 December 2026." />
      <Container className="pb-28">
        <div className="max-w-2xl">
          <h2 className={h2}>Who runs this site</h2>
          <p className={p}>
            This is the personal website of {site.name}. For any privacy question, email{" "}
            <a href={`mailto:${site.email}`} className="text-fg underline decoration-signal underline-offset-2">
              {site.email}
            </a>
            .
          </p>

          <h2 className={h2}>What is collected when you visit</h2>
          <p className={p}>
            The site counts page views to understand which pages and posts are read. For each view it records the page, the
            approximate country and city (derived by the hosting provider from your connection and not stored as an IP address),
            the device type, the browser name and the referring site. A one-way, daily-changing hash is used to count unique
            visitors; it cannot be turned back into an IP address and resets every day. No cookies are set for visitors and no
            data is used for advertising or sold.
          </p>
          <p className={p}>
            Reading progress and text-size preferences are kept in your own browser&apos;s local storage and never leave your device.
          </p>

          <h2 className={h2}>YouTube and Instagram connections</h2>
          <p className={p}>
            The site has a private owner area used only by {site.name} to publish his own short videos. It connects to his own
            YouTube channel through the YouTube API Services and to his own Instagram account through the Instagram API. These
            connections are used only to upload his videos and to read their view, like and comment counts. Access tokens are
            stored privately on the server, are not shared with anyone, and can be revoked at any time.
          </p>
          <p className={p}>
            Use of information received from Google APIs adheres to the{" "}
            <a href="https://developers.google.com/terms/api-services-user-data-policy" className="text-fg underline decoration-signal underline-offset-2">
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements. By using YouTube features you also agree to the{" "}
            <a href="https://www.youtube.com/t/terms" className="text-fg underline decoration-signal underline-offset-2">
              YouTube Terms of Service
            </a>{" "}
            and the{" "}
            <a href="https://policies.google.com/privacy" className="text-fg underline decoration-signal underline-offset-2">
              Google Privacy Policy
            </a>
            . Access can be revoked from{" "}
            <a href="https://myaccount.google.com/permissions" className="text-fg underline decoration-signal underline-offset-2">
              Google account permissions
            </a>
            .
          </p>

          <h2 className={h2}>Hosting and storage</h2>
          <p className={p}>
            The site is hosted on Vercel. Visit counts and owner settings are stored in an Upstash Redis database, and videos waiting
            to be published are stored in Vercel Blob. Daily visit statistics are deleted automatically after about four months.
          </p>

          <h2 className={h2}>Your choices</h2>
          <p className={p}>
            You can block the site&apos;s visit counter with any content blocker without losing any functionality. To ask about or
            remove anything related to you, email {site.email}.
          </p>
        </div>
      </Container>
    </>
  );
}
