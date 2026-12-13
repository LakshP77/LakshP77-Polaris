import { resumeImportMessage } from "@/services/profile/profileService";
import type { CareerProfile } from "@/types/profile";

type ProfileOverviewProps = {
  profile: CareerProfile;
};

export function ProfileOverview({ profile }: ProfileOverviewProps) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
      <h2 className="text-2xl font-semibold">{profile.name}</h2>

      <p className="mt-2 text-gray-400">{profile.education}</p>

      <p className="mt-1 text-gray-400">
        Expected graduation: {profile.graduationYear || "Not provided"}
      </p>
      {profile.resumeImport?.outcome && <p role="status" className="mt-4 text-amber-200">{resumeImportMessage(profile.resumeImport.outcome)}</p>}
      {Boolean(profile.resumeImport?.warnings?.length) && <details className="mt-4">
        <summary>Resume import limitations and source</summary>
        <ul>{profile.resumeImport?.warnings?.map((warning) => <li key={warning}>{warning}</li>)}</ul>
        <pre className="mt-3 whitespace-pre-wrap">{profile.resumeImport?.rawText}</pre>
      </details>}
    </div>
  );
}
