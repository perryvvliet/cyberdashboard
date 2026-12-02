/**
 * Fetch licensed assets for a BAM tag via Tenable workbenches API.
 * Mirrors the proven filter strategy from /api/exposure/by-tag.
 */

/**
 * @param {object} options
 * @param {string} options.bamTagName  e.g. "BAM: BT" or "BAM: TCSFLEET"
 * @param {object} options.tagObj      tag object from /tags/values
 * @param {string} options.tenableApiUrl
 * @param {object} options.headers
 * @param {typeof fetch} options.fetchImpl
 * @returns {Promise<{ assets: object[], count: number, source: string }>}
 */
async function fetchLicensedAssetsForBamTag({
  bamTagName,
  tagObj,
  tenableApiUrl,
  headers,
  fetchImpl,
}) {
  const fetchFn = fetchImpl || fetch;
  const divisionValue = (tagObj?.value || bamTagName.replace(/^BAM:\s*/i, '')).trim();
  const valueVariants = [divisionValue];
  if (divisionValue === 'TCSFLEET') valueVariants.push('TCS-FLEET');
  if (divisionValue === 'TCS-FLEET') valueVariants.push('TCSFLEET');
  const bamTagNoSpace = bamTagName.replace(/\s+/, '');

  const buildUrl = (tagValue, includeLicensed) => {
    const url = new URL(`${tenableApiUrl}/workbenches/assets`);
    url.searchParams.set('filter.0.filter', 'tag.BAM');
    url.searchParams.set('filter.0.quality', 'eq');
    url.searchParams.set('filter.0.value', tagValue);
    if (includeLicensed) {
      url.searchParams.set('filter.1.filter', 'is_licensed');
      url.searchParams.set('filter.1.quality', 'eq');
      url.searchParams.set('filter.1.value', 'true');
    }
    url.searchParams.set('all_fields', 'full');
    return url;
  };

  let assetsResponse = await fetchFn(buildUrl(divisionValue, true).toString(), { headers });

  if (!assetsResponse.ok && assetsResponse.status === 500) {
    for (const altValue of valueVariants) {
      if (altValue === divisionValue) continue;
      assetsResponse = await fetchFn(buildUrl(altValue, true).toString(), { headers });
      if (assetsResponse.ok) break;
    }
  }

  if (!assetsResponse.ok && assetsResponse.status === 500) {
    assetsResponse = await fetchFn(buildUrl(divisionValue, false).toString(), { headers });
    for (const altValue of valueVariants) {
      if (assetsResponse.ok) break;
      if (altValue === divisionValue) continue;
      assetsResponse = await fetchFn(buildUrl(altValue, false).toString(), { headers });
    }
  }

  if (!assetsResponse.ok && assetsResponse.status === 500) {
    const allAssetsUrl = new URL(`${tenableApiUrl}/workbenches/assets`);
    allAssetsUrl.searchParams.set('filter.0.filter', 'is_licensed');
    allAssetsUrl.searchParams.set('filter.0.quality', 'eq');
    allAssetsUrl.searchParams.set('filter.0.value', 'true');
    allAssetsUrl.searchParams.set('all_fields', 'full');
    const allAssetsResponse = await fetchFn(allAssetsUrl.toString(), { headers });

    if (allAssetsResponse.ok) {
      const allAssetsData = await allAssetsResponse.json();
      const allLicensedAssets = allAssetsData.assets || [];
      const acceptedValues = new Set([divisionValue, bamTagName, bamTagNoSpace, ...valueVariants]);
      const matchingAssets = allLicensedAssets.filter((asset) => {
        if (Array.isArray(asset.tags)) {
          return asset.tags.some((tag) => {
            if (tag.category !== 'BAM' && tag.key !== 'BAM') return false;
            const v = (tag.value || '').trim();
            return acceptedValues.has(v) || v.replace(/\s+/, '') === bamTagNoSpace;
          });
        }
        if (asset.tags && typeof asset.tags === 'object') {
          const bamVal = asset.tags.BAM;
          return (
            bamVal != null &&
            (acceptedValues.has(bamVal) ||
              String(bamVal).replace(/\s+/, '') === bamTagNoSpace.replace(/\s+/, ''))
          );
        }
        return false;
      });
      return { assets: matchingAssets, count: matchingAssets.length, source: 'workbench-fallback-filter' };
    }

    return { assets: [], count: 0, source: 'workbench-failed' };
  }

  if (!assetsResponse.ok) {
    return { assets: [], count: 0, source: `workbench-http-${assetsResponse.status}` };
  }

  const assetsData = await assetsResponse.json();
  const assets = assetsData.assets || [];
  return { assets, count: assets.length, source: 'workbench' };
}

/**
 * Average AES → CES for a list of assets (Tenable formula).
 */
function calculateCesFromAssets(assets) {
  if (!assets || assets.length === 0) return 0;
  let totalAES = 0;
  assets.forEach((asset) => {
    const aes =
      asset.exposure_score ||
      asset['aes.score'] ||
      asset.aes_score ||
      asset.aes?.score ||
      0;
    if (aes >= 0 && aes <= 1000) totalAES += aes;
  });
  return Math.round(totalAES / assets.length);
}

module.exports = {
  fetchLicensedAssetsForBamTag,
  calculateCesFromAssets,
};
