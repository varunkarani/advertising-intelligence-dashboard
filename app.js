(() => {
  const config = window.DASHBOARD_CONFIG;
  const state = {
    stories: [],
    filteredStories: [],
    watchlist: loadWatchlist(),
    filters: loadFilters(),
    loadedAt: null,
    sourceHealth: []
  };

  const els = {
    globalSearch: document.getElementById('globalSearch'),
    refreshBtn: document.getElementById('refreshBtn'),
    regionFilter: document.getElementById('regionFilter'),
    topicFilter: document.getElementById('topicFilter'),
    impactFilter: document.getElementById('impactFilter'),
    sourceTypeFilter: document.getElementById('sourceTypeFilter'),
    timeFilter: document.getElementById('timeFilter'),
    layoutMode: document.getElementById('layoutMode'),
    lastUpdated: document.getElementById('lastUpdated'),
    storyCount: document.getElementById('storyCount'),
    sourceCount: document.getElementById('sourceCount'),
    watchlistCount: document.getElementById('watchlistCount'),
    executivePulse: document.getElementById('executivePulse'),
    topicRadar: document.getElementById('topicRadar'),
    agencyMoves: document.getElementById('agencyMoves'),
    platformChanges: document.getElementById('platformChanges'),
    aiInnovation: document.getElementById('aiInnovation'),
    regulationDesk: document.getElementById('regulationDesk'),
    creativeIntel: document.getElementById('creativeIntel'),
    menaLens: document.getElementById('menaLens'),
    sourceTransparency: document.getElementById('sourceTransparency'),
    weeklySummary: document.getElementById('weeklySummary'),
    watchlistInput: document.getElementById('watchlistInput'),
    addWatchlistBtn: document.getElementById('addWatchlistBtn'),
    watchlistTags: document.getElementById('watchlistTags'),
    watchlistStories: document.getElementById('watchlistStories'),
    dashboard: document.getElementById('dashboard'),
    drawer: document.getElementById('drawer'),
    drawerTitle: document.getElementById('drawerTitle'),
    drawerEyebrow: document.getElementById('drawerEyebrow'),
    drawerBody: document.getElementById('drawerBody'),
    drawerClose: document.getElementById('drawerClose'),
    drawerBackdrop: document.getElementById('drawerBackdrop'),
    storyCardTemplate: document.getElementById('storyCardTemplate')
  };

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    buildFilters();
    bindEvents();
    hydrateFilterUI();
    renderWatchlistTags();
    await refreshAllData();
  }

  function buildFilters() {
    fillSelect(els.regionFilter, config.options.regions.map(v => ({ value: v, label: v })));
    fillSelect(els.topicFilter, config.options.topics.map(v => ({ value: v, label: v })));
    fillSelect(els.impactFilter, config.options.impact.map(v => ({ value: v, label: v })));
    fillSelect(els.sourceTypeFilter, config.options.sourceTypes.map(v => ({ value: v, label: v })));
    fillSelect(els.timeFilter, config.options.timeWindow);
    fillSelect(els.layoutMode, config.options.layoutModes);
  }

  function bindEvents() {
    [
      ['region', els.regionFilter],
      ['topic', els.topicFilter],
      ['impact', els.impactFilter],
      ['sourceType', els.sourceTypeFilter],
      ['timeWindow', els.timeFilter],
      ['layoutMode', els.layoutMode]
    ].forEach(([key, el]) => {
      el.addEventListener('change', () => {
        state.filters[key] = el.value;
        persistFilters();
        applyFiltersAndRender();
      });
    });

    els.globalSearch.addEventListener('input', () => {
      state.filters.search = els.globalSearch.value.trim();
      persistFilters();
      applyFiltersAndRender();
    });

    els.refreshBtn.addEventListener('click', refreshAllData);

    els.addWatchlistBtn.addEventListener('click', addWatchTerm);
    els.watchlistInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') addWatchTerm();
    });

    els.drawerClose.addEventListener('click', closeDrawer);
    els.drawerBackdrop.addEventListener('click', closeDrawer);

    document.querySelectorAll('[data-export]').forEach(btn => {
      btn.addEventListener('click', () => exportStories(btn.dataset.export));
    });
  }

  async function refreshAllData() {
    setLoadingState();
    const liveResult = await fetchSourceStories();
    state.sourceHealth = liveResult.health;

    let stories = liveResult.stories;
    if (!stories.length && config.enableMockFallback) {
      stories = config.mockStories.map(story => enrichStory(story));
    }

    state.stories = dedupeStories(stories).sort((a, b) => b.score - a.score);
    state.loadedAt = new Date();
    applyFiltersAndRender();
  }

  async function fetchSourceStories() {
    const sourceHealth = [];
    const allStories = [];

    await Promise.all(config.sources.map(async source => {
      try {
        const stories = await fetchSource(source);
        const enriched = stories.map(s => enrichStory({ ...s, sourceId: source.id, source: source.name, sourceType: source.type, region: s.region || source.region, topic: s.topic || source.topic }));
        allStories.push(...enriched);
        sourceHealth.push({ source: source.name, status: 'Live', count: enriched.length, type: source.type, region: source.region, freshness: 'Live pull succeeded' });
      } catch (error) {
        sourceHealth.push({ source: source.name, status: 'Fallback', count: 0, type: source.type, region: source.region, freshness: error.message });
      }
    }));

    return { stories: allStories, health: sourceHealth };
  }

  async function fetchSource(source) {
    const url = `${config.rssProxyBase}${encodeURIComponent(source.feedUrl)}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Proxy fetch failed: ${response.status}`);
    const data = await response.json();

    if (!data.items || !Array.isArray(data.items) || !data.items.length) {
      throw new Error('No feed items returned');
    }

    return data.items.slice(0, 10).map(item => {
      const derived = deriveStoryMeta(item, source);
      return {
        id: `${source.id}-${hashCode(item.link || item.title || Math.random().toString())}`,
        title: item.title || 'Untitled story',
        summary: cleanSummary(item.description || item.content || item.contentSnippet || 'No summary available.'),
        link: item.link || source.homepage,
        publishedAt: item.pubDate || new Date().toISOString(),
        tags: derived.tags,
        module: derived.module,
        whyItMatters: derived.whyItMatters,
        strategicImplication: derived.strategicImplication,
        impact: derived.impact,
        ...derived
      };
    });
  }

  function deriveStoryMeta(item, source) {
    const text = `${item.title || ''} ${cleanSummary(item.description || '')}`.toLowerCase();
    const tags = [...source.keywords.filter(k => text.includes(k.toLowerCase()))];

    let topic = source.topic;
    if (hasAny(text, ['ai', 'generative', 'agentic'])) topic = 'AI in Advertising';
    else if (hasAny(text, ['privacy', 'measurement', 'cookie', 'consent', 'standards', 'attribution'])) topic = 'Privacy & Regulation';
    else if (hasAny(text, ['campaign', 'creative', 'brand', 'influencer'])) topic = 'Creative & Campaigns';
    else if (hasAny(text, ['agency', 'account', 'leadership', 'review', 'pitch', 'wpp', 'publicis', 'omnicom'])) topic = 'Agency World';
    else if (hasAny(text, ['retail media', 'commerce'])) topic = 'Retail Media & Commerce';
    else if (hasAny(text, ['google', 'meta', 'tiktok', 'youtube', 'facebook', 'instagram', 'linkedin'])) topic = 'Media & Platforms';

    const module = mapTopicToModules(topic, source.moduleHints);
    const impact = inferImpact(text, source.type);
    const region = inferRegion(text, source.region);

    return {
      topic,
      module,
      impact,
      region,
      tags: Array.from(new Set(tags.concat([topic]))),
      whyItMatters: buildWhyItMatters(topic, text),
      strategicImplication: buildStrategicImplication(topic),
      moveType: inferMoveType(text),
      platform: inferPlatform(text),
      affectedTeams: inferAffectedTeams(topic, text)
    };
  }

  function enrichStory(story) {
    const source = config.sources.find(s => s.id === story.sourceId) || {};
    const score = calculateStoryScore(story, source);
    return {
      ...story,
      score,
      publishedAt: new Date(story.publishedAt).toISOString(),
      normalizedDate: new Date(story.publishedAt),
      corroborationCount: Math.max(1, Math.floor(score / 25)),
      sourceHomepage: source.homepage || story.link,
      sourceCredibility: source.credibility || 7,
      affectedTeams: story.affectedTeams || inferAffectedTeams(story.topic, `${story.title} ${story.summary}`),
      platform: story.platform || inferPlatform(`${story.title} ${story.summary}`),
      moveType: story.moveType || inferMoveType(`${story.title} ${story.summary}`)
    };
  }

  function calculateStoryScore(story, source) {
    const now = Date.now();
    const published = new Date(story.publishedAt).getTime();
    const ageHours = Math.max(1, (now - published) / 36e5);
    const recencyWeight = Math.max(5, 40 - ageHours / 8);
    const impactWeight = story.impact === 'High' ? 30 : story.impact === 'Medium' ? 18 : 8;
    const sourceWeight = (source.credibility || 7) * 2;
    const topicWeight = ['AI in Advertising', 'Privacy & Regulation', 'Agency World', 'MENA Market Moves'].includes(story.topic) ? 10 : 5;
    return Math.round(recencyWeight + impactWeight + sourceWeight + topicWeight);
  }

  function applyFiltersAndRender() {
    const filtered = state.stories.filter(story => {
      if (state.filters.region !== 'All' && story.region !== state.filters.region) return false;
      if (state.filters.topic !== 'All' && story.topic !== state.filters.topic) return false;
      if (state.filters.impact !== 'All' && story.impact !== state.filters.impact) return false;
      if (state.filters.sourceType !== 'All' && story.sourceType !== state.filters.sourceType) return false;
      if (!withinTimeWindow(story.publishedAt, state.filters.timeWindow)) return false;
      if (state.filters.search) {
        const hay = `${story.title} ${story.summary} ${story.tags.join(' ')} ${story.source} ${story.topic} ${story.region}`.toLowerCase();
        if (!hay.includes(state.filters.search.toLowerCase())) return false;
      }
      return true;
    });

    state.filteredStories = filtered;
    renderDashboard();
    persistFilters();
  }

  function renderDashboard() {
    els.dashboard.className = `dashboard-grid layout-${state.filters.layoutMode}`;
    els.lastUpdated.textContent = state.loadedAt ? formatDateTime(state.loadedAt) : 'Never';
    els.storyCount.textContent = `${state.filteredStories.length}`;
    els.sourceCount.textContent = `${config.sources.length}`;
    els.watchlistCount.textContent = `${state.watchlist.length}`;

    renderExecutivePulse();
    renderTopicRadar();
    renderAgencyMoves();
    renderPlatformChanges();
    renderAiInnovation();
    renderRegulationDesk();
    renderCreativeIntel();
    renderMenaLens();
    renderSourceTransparency();
    renderWeeklySummary();
    renderWatchlistStories();
  }

  function renderExecutivePulse() {
    const stories = state.filteredStories.slice(0, 5);
    renderCardCollection(els.executivePulse, stories, 'No signal yet. Add a working feed proxy or widen the filters.');
  }

  function renderTopicRadar() {
    if (!state.filteredStories.length) return renderEmpty(els.topicRadar, 'No topic data available for the current filters.');
    const map = new Map();

    config.topicDefinitions.forEach(topic => {
      const items = state.filteredStories.filter(s => s.topic === topic);
      map.set(topic, {
        topic,
        count24: items.filter(i => withinTimeWindow(i.publishedAt, '24h')).length,
        count7: items.filter(i => withinTimeWindow(i.publishedAt, '7d')).length,
        count30: items.filter(i => withinTimeWindow(i.publishedAt, '30d')).length,
        topSource: mostCommon(items.map(i => i.source)),
        topCompanies: extractNamedEntities(items).slice(0, 3),
        stories: items.slice(0, 4)
      });
    });

    els.topicRadar.innerHTML = '';
    Array.from(map.values()).forEach(entry => {
      const card = document.createElement('article');
      card.className = 'topic-card';
      card.innerHTML = `
        <h3>${entry.topic}</h3>
        <p class="small">${entry.stories[0]?.summary || 'No fresh items in this category right now.'}</p>
        <div class="topic-stats">
          <span class="pill">24h: ${entry.count24}</span>
          <span class="pill">7d: ${entry.count7}</span>
          <span class="pill">30d: ${entry.count30}</span>
          <span class="pill">Top source: ${entry.topSource || 'N/A'}</span>
        </div>
      `;
      card.addEventListener('click', () => openTopicDrawer(entry));
      els.topicRadar.appendChild(card);
    });
  }

  function renderAgencyMoves() {
    const stories = state.filteredStories
      .filter(s => s.topic === 'Agency World' || ['account win', 'leadership', 'restructure', 'partnership', 'm&a'].includes(s.moveType))
      .slice(0, 12);

    if (!stories.length) return renderEmpty(els.agencyMoves, 'No agency or account movement matched the current filters.');

    els.agencyMoves.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Headline</th>
            <th>Move Type</th>
            <th>Region</th>
            <th>Impact</th>
            <th>Source</th>
            <th>Date</th>
          </tr>
        </thead>
        <tbody>
          ${stories.map(story => `
            <tr data-story-id="${story.id}" class="clickable-row">
              <td><strong>${escapeHtml(story.title)}</strong><div class="small">${escapeHtml(story.strategicImplication || '')}</div></td>
              <td>${story.moveType || 'industry move'}</td>
              <td>${story.region}</td>
              <td>${story.impact}</td>
              <td>${story.source}</td>
              <td>${formatDate(story.publishedAt)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
    bindStoryRows(els.agencyMoves, stories);
  }

  function renderPlatformChanges() {
    const stories = state.filteredStories
      .filter(s => ['Media & Platforms', 'Search / Social / Video / CTV', 'AI in Advertising'].includes(s.topic) || s.platform !== 'General')
      .slice(0, 10);

    if (!stories.length) return renderEmpty(els.platformChanges, 'No platform updates for the current filters.');

    els.platformChanges.innerHTML = stories.map(story => `
      <article class="timeline-item clickable impact-${story.impact.toLowerCase()}" data-story-id="${story.id}">
        <div class="story-meta-top">
          <span class="badge">${story.platform || 'General'}</span>
          <span class="badge">${story.impact} impact</span>
          <span class="badge">${formatDate(story.publishedAt)}</span>
        </div>
        <h4>${escapeHtml(story.title)}</h4>
        <p class="small">${escapeHtml(story.whyItMatters)}</p>
        <div class="story-tags">${story.affectedTeams.map(t => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>
      </article>
    `).join('');
    bindStoryRows(els.platformChanges, stories);
  }

  function renderAiInnovation() {
    const stories = state.filteredStories.filter(s => s.topic === 'AI in Advertising').slice(0, 8);
    renderCardCollection(els.aiInnovation, stories, 'No AI items matched the current filters.');
  }

  function renderRegulationDesk() {
    const stories = state.filteredStories.filter(s => ['Privacy & Regulation', 'Measurement & Attribution'].includes(s.topic)).slice(0, 8);
    renderCardCollection(els.regulationDesk, stories, 'No privacy, standards, or measurement items matched the current filters.');
  }

  function renderCreativeIntel() {
    const stories = state.filteredStories.filter(s => s.topic === 'Creative & Campaigns').slice(0, 9);
    renderCardCollection(els.creativeIntel, stories, 'No creative or campaign stories matched the current filters.');
  }

  function renderMenaLens() {
    const stories = state.filteredStories.filter(s => ['MENA', 'GCC', 'UAE', 'Saudi', 'Qatar', 'Egypt'].includes(s.region) || s.topic === 'MENA Market Moves').slice(0, 8);
    renderCardCollection(els.menaLens, stories, 'No MENA or GCC items matched the current filters.');
  }

  function renderSourceTransparency() {
    const sourceMap = config.sources.map(src => {
      const stories = state.filteredStories.filter(s => s.sourceId === src.id);
      return {
        name: src.name,
        type: src.type,
        region: src.region,
        count: stories.length,
        avgImpact: stories.length ? averageImpact(stories) : 'N/A',
        latest: stories[0]?.publishedAt || null,
        health: state.sourceHealth.find(s => s.source === src.name)?.status || 'Unknown',
        homepage: src.homepage
      };
    });

    els.sourceTransparency.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Source</th>
            <th>Type</th>
            <th>Region</th>
            <th>Stories</th>
            <th>Avg Impact</th>
            <th>Latest</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${sourceMap.map(src => `
            <tr>
              <td><a href="${src.homepage}" target="_blank" rel="noopener noreferrer">${src.name}</a></td>
              <td>${src.type}</td>
              <td>${src.region}</td>
              <td>${src.count}</td>
              <td>${src.avgImpact}</td>
              <td>${src.latest ? formatDate(src.latest) : 'N/A'}</td>
              <td>${src.health}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  function renderWeeklySummary() {
    const stories = state.filteredStories.slice(0, 18);
    if (!stories.length) return renderEmpty(els.weeklySummary, 'No summary available yet.');

    const topThemes = mostCommonN(stories.map(s => s.topic), 4);
    const topPlatforms = mostCommonN(stories.map(s => s.platform).filter(Boolean), 4);
    const regions = mostCommonN(stories.map(s => s.region), 4);

    els.weeklySummary.innerHTML = `
      <section class="summary-block">
        <h4>What matters most</h4>
        <ul>
          ${stories.slice(0, 5).map(s => `<li><strong>${escapeHtml(s.title)}</strong>: ${escapeHtml(s.whyItMatters)}</li>`).join('')}
        </ul>
      </section>
      <section class="summary-block">
        <h4>Monday morning talking points</h4>
        <ul>
          <li>The dominant themes right now are ${topThemes.join(', ') || 'unclear'}, so this is where leadership attention should go first.</li>
          <li>Platform updates are clustering around ${topPlatforms.join(', ') || 'major channels'}, which means ops and media leads should review workflow implications.</li>
          <li>Regional attention is concentrated in ${regions.join(', ') || 'global coverage'}, so regional leaders should pressure-test local relevance before copying global moves.</li>
        </ul>
      </section>
      <section class="summary-block">
        <h4>What practitioners should test</h4>
        <ul>
          ${buildPracticalTests(stories).map(item => `<li>${escapeHtml(item)}</li>`).join('')}
        </ul>
      </section>
      <section class="summary-block">
        <h4>What to ignore</h4>
        <ul>
          <li>Do not confuse volume with significance. Repeated coverage of the same product update is still one signal.</li>
          <li>Do not assume every AI launch is enterprise-ready. Most need workflow validation, QA, and governance first.</li>
        </ul>
      </section>
    `;
  }

  function renderWatchlistStories() {
    const terms = state.watchlist;
    if (!terms.length) return renderEmpty(els.watchlistStories, 'Add a watch term to turn this into a personal monitoring layer.');
    const stories = state.filteredStories.filter(story => {
      const hay = `${story.title} ${story.summary} ${story.tags.join(' ')} ${story.source} ${story.region}`.toLowerCase();
      return terms.some(term => hay.includes(term.toLowerCase()));
    }).slice(0, 12);

    if (!stories.length) return renderEmpty(els.watchlistStories, 'No watchlist matches for the current filters yet.');

    els.watchlistStories.innerHTML = stories.map(story => `
      <article class="compact-item clickable" data-story-id="${story.id}">
        <h4>${escapeHtml(story.title)}</h4>
        <p class="small">${story.source} · ${story.region} · ${formatDate(story.publishedAt)}</p>
      </article>
    `).join('');
    bindStoryRows(els.watchlistStories, stories);
  }

  function renderCardCollection(container, stories, emptyMessage) {
    if (!stories.length) return renderEmpty(container, emptyMessage);
    container.innerHTML = '';
    stories.forEach(story => container.appendChild(buildStoryCard(story)));
  }

  function buildStoryCard(story) {
    const node = els.storyCardTemplate.content.firstElementChild.cloneNode(true);
    node.dataset.storyId = story.id;
    node.classList.add(`impact-${story.impact.toLowerCase()}`);
    node.querySelector('.story-meta-top').innerHTML = `
      <span class="badge">${story.source}</span>
      <span class="badge">${story.region}</span>
      <span class="badge">${story.impact}</span>
    `;
    node.querySelector('.story-title').textContent = story.title;
    node.querySelector('.story-summary').textContent = story.summary;
    node.querySelector('.story-tags').innerHTML = story.tags.slice(0, 4).map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
    node.querySelector('.story-footer').innerHTML = `
      <span class="small">${formatDate(story.publishedAt)}</span>
      <span class="small">Score ${story.score}</span>
    `;
    node.addEventListener('click', () => openStoryDrawer(story));
    return node;
  }

  function openStoryDrawer(story) {
    els.drawerEyebrow.textContent = `${story.source} · ${story.topic} · ${story.region}`;
    els.drawerTitle.textContent = story.title;
    els.drawerBody.innerHTML = `
      <p>${escapeHtml(story.summary)}</p>
      <p><strong>Why it matters:</strong> ${escapeHtml(story.whyItMatters || 'No note available.')}</p>
      <p><strong>Strategic implication:</strong> ${escapeHtml(story.strategicImplication || 'No implication available.')}</p>
      <p><strong>Affected teams:</strong> ${story.affectedTeams.map(escapeHtml).join(', ')}</p>
      <p><strong>Impact:</strong> ${story.impact} | <strong>Corroboration:</strong> ${story.corroborationCount}</p>
      <div class="footer-links">
        <a href="${story.link}" target="_blank" rel="noopener noreferrer">Open source story</a>
        <a href="${story.sourceHomepage || story.link}" target="_blank" rel="noopener noreferrer">Visit source homepage</a>
      </div>
      <p class="small">Published ${formatDateTime(story.publishedAt)}.</p>
    `;
    els.drawer.classList.add('open');
    els.drawer.setAttribute('aria-hidden', 'false');
  }

  function openTopicDrawer(entry) {
    els.drawerEyebrow.textContent = `Topic radar`;
    els.drawerTitle.textContent = entry.topic;
    els.drawerBody.innerHTML = `
      <p><strong>24h:</strong> ${entry.count24} stories · <strong>7d:</strong> ${entry.count7} · <strong>30d:</strong> ${entry.count30}</p>
      <p><strong>Top source:</strong> ${entry.topSource || 'N/A'}</p>
      <p><strong>Top companies:</strong> ${entry.topCompanies.join(', ') || 'N/A'}</p>
      <h4>Recent stories</h4>
      <div class="compact-list">
        ${entry.stories.length ? entry.stories.map(story => `
          <article class="compact-item">
            <h4>${escapeHtml(story.title)}</h4>
            <p class="small">${story.source} · ${formatDate(story.publishedAt)}</p>
            <p>${escapeHtml(story.summary)}</p>
            <a href="${story.link}" target="_blank" rel="noopener noreferrer">Open story</a>
          </article>
        `).join('') : '<p>No fresh stories in this bucket.</p>'}
      </div>
    `;
    els.drawer.classList.add('open');
    els.drawer.setAttribute('aria-hidden', 'false');
  }

  function closeDrawer() {
    els.drawer.classList.remove('open');
    els.drawer.setAttribute('aria-hidden', 'true');
  }

  function bindStoryRows(container, stories) {
    container.querySelectorAll('[data-story-id]').forEach(node => {
      node.addEventListener('click', () => {
        const story = stories.find(s => s.id === node.dataset.storyId);
        if (story) openStoryDrawer(story);
      });
    });
  }

  function addWatchTerm() {
    const term = els.watchlistInput.value.trim();
    if (!term) return;
    if (!state.watchlist.some(t => t.toLowerCase() === term.toLowerCase())) {
      state.watchlist.push(term);
      persistWatchlist();
      renderWatchlistTags();
      renderWatchlistStories();
      els.watchlistCount.textContent = `${state.watchlist.length}`;
    }
    els.watchlistInput.value = '';
  }

  function renderWatchlistTags() {
    if (!state.watchlist.length) {
      els.watchlistTags.innerHTML = '<div class="empty-state">No watchlist terms yet.</div>';
      return;
    }
    els.watchlistTags.innerHTML = state.watchlist.map(term => `
      <span class="pill watch-tag">${escapeHtml(term)} <button data-watch-remove="${escapeHtml(term)}">×</button></span>
    `).join('');
    els.watchlistTags.querySelectorAll('[data-watch-remove]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.watchlist = state.watchlist.filter(t => t !== btn.dataset.watchRemove);
        persistWatchlist();
        renderWatchlistTags();
        renderWatchlistStories();
        els.watchlistCount.textContent = `${state.watchlist.length}`;
      });
    });
  }

  function exportStories(moduleName) {
    const moduleStories = state.filteredStories.filter(story => story.module?.includes(moduleName) || moduleName === 'executivePulse');
    const payload = moduleStories.map(story => ({
      title: story.title,
      source: story.source,
      region: story.region,
      topic: story.topic,
      impact: story.impact,
      publishedAt: story.publishedAt,
      link: story.link,
      whyItMatters: story.whyItMatters
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${moduleName}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function setLoadingState() {
    [els.executivePulse, els.topicRadar, els.agencyMoves, els.platformChanges, els.aiInnovation, els.regulationDesk, els.creativeIntel, els.menaLens, els.sourceTransparency, els.weeklySummary, els.watchlistStories].forEach(el => {
      el.innerHTML = '<div class="loading-state">Refreshing live sources...</div>';
    });
  }

  function renderEmpty(container, message) {
    container.innerHTML = `<div class="empty-state">${escapeHtml(message)}</div>`;
  }

  function fillSelect(select, options) {
    select.innerHTML = options.map(opt => `<option value="${opt.value}">${opt.label}</option>`).join('');
  }

  function hydrateFilterUI() {
    els.regionFilter.value = state.filters.region;
    els.topicFilter.value = state.filters.topic;
    els.impactFilter.value = state.filters.impact;
    els.sourceTypeFilter.value = state.filters.sourceType;
    els.timeFilter.value = state.filters.timeWindow;
    els.layoutMode.value = state.filters.layoutMode;
    els.globalSearch.value = state.filters.search;
  }

  function withinTimeWindow(dateIso, timeWindow) {
    const date = new Date(dateIso).getTime();
    const now = Date.now();
    const windows = { '24h': 24, '7d': 168, '30d': 720 };
    return (now - date) <= windows[timeWindow] * 36e5;
  }

  function mapTopicToModules(topic, fallback = []) {
    const map = {
      'Agency World': ['executivePulse', 'agencyMoves', 'weeklySummary'],
      'Media & Platforms': ['executivePulse', 'platformChanges', 'weeklySummary'],
      'Adtech & Martech': ['executivePulse', 'platformChanges', 'weeklySummary'],
      'AI in Advertising': ['executivePulse', 'aiInnovation', 'platformChanges', 'weeklySummary'],
      'Retail Media & Commerce': ['executivePulse', 'topicRadar', 'weeklySummary'],
      'Measurement & Attribution': ['executivePulse', 'regulationDesk', 'weeklySummary'],
      'Privacy & Regulation': ['executivePulse', 'regulationDesk', 'weeklySummary'],
      'Creative & Campaigns': ['executivePulse', 'creativeIntel', 'weeklySummary'],
      'Search / Social / Video / CTV': ['executivePulse', 'platformChanges', 'weeklySummary'],
      'MENA Market Moves': ['executivePulse', 'menaLens', 'weeklySummary']
    };
    return Array.from(new Set([...(map[topic] || []), ...fallback]));
  }

  function inferImpact(text, sourceType) {
    if (sourceType === 'Official' && hasAny(text, ['new', 'launch', 'update', 'measurement', 'privacy', 'ai'])) return 'High';
    if (hasAny(text, ['privacy', 'regulation', 'leadership', 'acquisition', 'merger', 'account', 'pitch'])) return 'High';
    if (hasAny(text, ['campaign', 'creative', 'trend', 'product preview', 'commerce'])) return 'Medium';
    return 'Low';
  }

  function inferRegion(text, fallback) {
    if (hasAny(text, ['saudi', 'riyadh', 'ksa'])) return 'Saudi';
    if (hasAny(text, ['uae', 'dubai', 'abu dhabi'])) return 'UAE';
    if (hasAny(text, ['mena', 'middle east', 'gcc'])) return 'MENA';
    if (hasAny(text, ['qatar'])) return 'Qatar';
    if (hasAny(text, ['egypt'])) return 'Egypt';
    if (hasAny(text, ['europe', 'uk', 'britain'])) return 'Europe';
    if (hasAny(text, ['us', 'united states', 'america'])) return 'US';
    return fallback || 'Global';
  }

  function inferMoveType(text) {
    if (hasAny(text, ['account', 'win', 'appoints'])) return 'account win';
    if (hasAny(text, ['leadership', 'ceo', 'chief', 'officer'])) return 'leadership';
    if (hasAny(text, ['restructure', 'reorganize'])) return 'restructure';
    if (hasAny(text, ['acquisition', 'merger'])) return 'm&a';
    if (hasAny(text, ['partnership'])) return 'partnership';
    return 'industry move';
  }

  function inferPlatform(text) {
    if (hasAny(text, ['google', 'youtube', 'performance max'])) return 'Google';
    if (hasAny(text, ['meta', 'facebook', 'instagram'])) return 'Meta';
    if (hasAny(text, ['tiktok'])) return 'TikTok';
    if (hasAny(text, ['amazon'])) return 'Amazon';
    if (hasAny(text, ['linkedin'])) return 'LinkedIn';
    if (hasAny(text, ['snap', 'snapchat'])) return 'Snap';
    return 'General';
  }

  function inferAffectedTeams(topic, text) {
    const teams = [];
    if (hasAny(text, ['creative', 'campaign', 'brand'])) teams.push('Creative');
    if (hasAny(text, ['measurement', 'attribution', 'privacy', 'consent'])) teams.push('Analytics');
    if (hasAny(text, ['media', 'ads', 'platform', 'buying'])) teams.push('Media');
    if (hasAny(text, ['api', 'workflow', 'automation', 'ai'])) teams.push('Operations');
    if (topic === 'MENA Market Moves') teams.push('Leadership');
    if (!teams.length) teams.push('Leadership', 'Strategy');
    return Array.from(new Set(teams));
  }

  function buildWhyItMatters(topic, text) {
    const map = {
      'Agency World': 'This affects competitive positioning, talent flow, and pipeline thinking.',
      'Media & Platforms': 'Platform updates change how money gets spent and how teams operate.',
      'Adtech & Martech': 'Stack changes alter data flows, measurement, and activation capability.',
      'AI in Advertising': 'This has direct implications for speed, quality control, and operating model design.',
      'Retail Media & Commerce': 'Commerce media is increasingly tied to budget reallocation and retailer leverage.',
      'Measurement & Attribution': 'If measurement changes, reporting confidence and investment decisions change with it.',
      'Privacy & Regulation': 'This is upstream risk. Ignore it early and it becomes a client problem later.',
      'Creative & Campaigns': 'This shows where the market is making work that cuts through or shifts category norms.',
      'Search / Social / Video / CTV': 'Channel updates alter delivery, targeting, creative fit, and reporting.',
      'MENA Market Moves': 'Regional context matters. Global headlines often miss what is actually shifting in this market.'
    };
    if (hasAny(text, ['ai', 'agentic'])) return 'This is not just another feature release. It points to a broader shift in workflow expectations.';
    return map[topic] || 'This is strategically relevant to how agencies and marketers prioritize work.';
  }

  function buildStrategicImplication(topic) {
    const map = {
      'Agency World': 'Track operating model change, talent shifts, and account concentration risk.',
      'Media & Platforms': 'Review impact on media planning, activation, and reporting processes.',
      'Adtech & Martech': 'Pressure-test integration, governance, and adoption complexity before expanding tools.',
      'AI in Advertising': 'Focus on QA, governance, and clear use cases instead of adopting AI for optics.',
      'Retail Media & Commerce': 'Reassess channel roles and partner leverage in commerce-heavy sectors.',
      'Measurement & Attribution': 'Update client narratives before measurement gaps become trust issues.',
      'Privacy & Regulation': 'Audit exposure now. Waiting until procurement asks is too late.',
      'Creative & Campaigns': 'Use this as inspiration input, not as an excuse to imitate without context.',
      'Search / Social / Video / CTV': 'Revisit campaign design and reporting assumptions tied to platform behavior.',
      'MENA Market Moves': 'Localize interpretation. Do not over-import Western narratives into GCC planning.'
    };
    return map[topic] || 'Review strategic relevance before treating this as routine news.';
  }

  function extractNamedEntities(stories) {
    const entities = [];
    const pattern = /\b(Publicis|WPP|Omnicom|Dentsu|Havas|Meta|Google|TikTok|Amazon|IAB|Saudi|UAE|MENA|Retail Media)\b/gi;
    stories.forEach(story => {
      const matches = `${story.title} ${story.summary}`.match(pattern);
      if (matches) entities.push(...matches.map(m => normalizeCaps(m)));
    });
    return mostCommonN(entities, 5);
  }

  function buildPracticalTests(stories) {
    const suggestions = [];
    if (stories.some(s => s.topic === 'AI in Advertising')) suggestions.push('Test one AI-assisted workflow in a controlled production environment and compare time saved versus QA cost.');
    if (stories.some(s => s.topic === 'Privacy & Regulation')) suggestions.push('Review measurement dependencies that could fail under tighter consent or ID conditions.');
    if (stories.some(s => s.platform === 'TikTok')) suggestions.push('Audit whether current social creative is native enough for TikTok rather than repurposed from other channels.');
    if (stories.some(s => s.platform === 'Google')) suggestions.push('Review where Google automation is being used blindly and where human steering still materially improves outcomes.');
    if (!suggestions.length) suggestions.push('Use this dashboard to shortlist three developments worth discussing in the next leadership or capability meeting.');
    return suggestions;
  }

  function averageImpact(stories) {
    const score = stories.reduce((sum, s) => sum + (s.impact === 'High' ? 3 : s.impact === 'Medium' ? 2 : 1), 0) / stories.length;
    return score >= 2.5 ? 'High' : score >= 1.5 ? 'Medium' : 'Low';
  }

  function dedupeStories(stories) {
    const seen = new Set();
    return stories.filter(story => {
      const key = normalizeKey(story.title);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function cleanSummary(html) {
    const div = document.createElement('div');
    div.innerHTML = html;
    return (div.textContent || div.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 260) || 'No summary available.';
  }

  function formatDate(iso) {
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(new Date(iso));
  }

  function formatDateTime(date) {
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));
  }

  function hasAny(text, terms) {
    return terms.some(term => text.includes(term));
  }

  function mostCommon(values) {
    const counts = values.reduce((acc, value) => {
      if (!value) return acc;
      acc[value] = (acc[value] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  }

  function mostCommonN(values, n) {
    const counts = values.reduce((acc, value) => {
      if (!value) return acc;
      acc[value] = (acc[value] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, n).map(([value]) => value);
  }

  function normalizeCaps(value) {
    return value.split(' ').map(v => v.charAt(0).toUpperCase() + v.slice(1).toLowerCase()).join(' ');
  }

  function normalizeKey(text) {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function hashCode(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) - hash) + str.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash);
  }

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function loadWatchlist() {
    try {
      const raw = JSON.parse(localStorage.getItem(config.localStorageKeys.watchlist) || 'null');
      return Array.isArray(raw) && raw.length ? raw : [...config.watchlistSeed];
    } catch {
      return [...config.watchlistSeed];
    }
  }

  function persistWatchlist() {
    localStorage.setItem(config.localStorageKeys.watchlist, JSON.stringify(state.watchlist));
  }

  function loadFilters() {
    try {
      const raw = JSON.parse(localStorage.getItem(config.localStorageKeys.filters) || 'null');
      return { ...config.defaultFilters, ...(raw || {}) };
    } catch {
      return { ...config.defaultFilters };
    }
  }

  function persistFilters() {
    localStorage.setItem(config.localStorageKeys.filters, JSON.stringify(state.filters));
  }
})();
