# Cached API build recovery (private QA)

The standard API image build remains the primary route. Use the cached route only when Docker-side installation is demonstrably constrained by memory and the entire dependency and base build input set is unchanged. It derives from an existing verified Linux API image; it never copies host-native node_modules, reuses built JS, changes the live container, or installs packages. Obtain owner approval for private QA build; separate migration/deploy approval and checks are required.

Pinned local images have no registry RepoDigest (they were never pushed). Verify the full local content-addressed image ID, source revision label, and API dependency lock graph before use. The wrapper authorizes a digest-named local image alias only after that full ID matches and rechecks the alias after the build. A changed or absent input locks out the cached path. The retained original tag protects the rollback image.

```powershell
.\scripts\build-api-private-qa-cached.ps1 -SourceRevision 960988ea1acabf92fb521ff9a0d87582a0b7acfe -BaseTag uokay-api-private-qa:0ce17d1 -BaseImageId sha256:c62649a58a8e5dfc76008099bd07e9c7758d401fcab1eddbfddac58e2fc35918 -CandidateTag uokay-api-private-qa:960988e-cached
```

The wrapper refuses a preexisting output tag, RAM below 2.5 GiB at start or just before build, a cache revision mismatch and dependency/build input changes. While active, monitor Windows free memory; cancel only this build if it becomes unsafe. It archives relevant tracked source at the exact requested commit, rejects secret/artifact paths in the Docker context, removes stale source and dist *in the derived image layer only*, then regenerates Prisma 7.10.1 and builds Nest with the pinned existing Linux toolchain, 768 MB Node heap, no network and a syntactically valid unused loopback DATABASE_URL. Preserves original node user, entrypoint and development-only scope. The image labels source revision, base content ID, and archive SHA256. No live database or backend is touched.

## Verified December 23, 2026 candidate

- Base source 0ce17d162a2fc4fb20b4fc29b8004b9f927f232f, full image ID sha256:c62649a58a8e5dfc76008099bd07e9c7758d401fcab1eddbfddac58e2fc35918. Linux amd64, Node 24.24.0, pnpm 11.25.0, Prisma 7.10.1; existing Linux-installed API tools.
- Candidate source 960988ea1acabf92fb521ff9a0d87582a0b7acfe; remote afd98cf only changed website Nginx config and QA documentation, so API inputs unchanged. Git source archive SHA256 39371e9f800e32518129da8e837c37ac04a17ac389b4faa1fb470cc4aa43f26c.
- Verified root/API/contracts lock importers, lock version, settings, overrides identical; cached API-filtered lock has 910 package records, all equal to original graph, and 911 snapshots, of which five have only optional:true metadata from filtering. No added packages or versions.
- Actual cached build stage finished in 27.3 seconds, validated schema, regenerated Prisma and compiled Nest. Candidate tag uokay-api-private-qa:960988e-cached, image ID sha256:fb9a9178a47b9e753e7ada85c50b824e17faf82c4410c10960976598717fc5b4. RAM 2.87 GiB start, 2.95 GiB after. The original cached image remains intact.
- Actual candidate startup on a newly created private internal Docker network and disposable PostgreSQL 18, memory-capped, no exposed ports or live DB: all 50 migrations deployed; generated Prisma model SpinAdGrant verified new fields and location enum values. API health 200, session-switch capabilities 200, unauthenticated spin and Admin spin config 401. Temporary fixture containers and network removed.
- This documents a source and isolated image smoke result, not a live migration or deployment. The newer native-ad/test-cart branch has a changed lockfile and must receive its own proper frozen dependency verification; this exact cache may not be used blindly for it.
