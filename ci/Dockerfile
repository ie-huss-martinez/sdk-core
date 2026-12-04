# The browser test image (ADR 0025): Playwright's, with the browsers and their
# system libraries preinstalled. CI's package jobs run in it, and
# verify.yml's image job reads it from the FROM line below, so this is its
# only copy (ADR 0064). Locally,
# sdk-config's hm-in-image and hm-test-visual build their image from the FROM
# line (ADR 0049). Dependabot proposes digest and tag updates. playwright and
# @playwright/test are pinned exactly to the tag's version and move with it in
# the same pull request; hm-check-playwright-image checks that (ADR 0025).
FROM mcr.microsoft.com/playwright:v1.65.2-noble@sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5
