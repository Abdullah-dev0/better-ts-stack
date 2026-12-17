import { getLatestVersion, getWeeklyDownloads } from "@/lib/npm-downloads";

const numberFormatter = new Intl.NumberFormat("en-US");

// npm figures, each read where it is shown and wrapped in <Suspense> there, so
// the rest of the page does not wait for the registry. fetch() dedupes the
// requests within a render

export async function ReleaseVersion({ prefix = "v" }: { prefix?: string }) {
  const version = await getLatestVersion();
  return version ? `${prefix}${version}` : "latest";
}

export async function WeeklyDownloads() {
  const downloads = await getWeeklyDownloads();
  return downloads ? numberFormatter.format(downloads.downloads) : "n/a";
}
