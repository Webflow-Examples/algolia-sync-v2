/*
I'm responsible for reading from the Webflow CMS and populating into an Algolia index.

In theory, I should only be run once, but if you clear out the index you can run this again.
*/
import { algoliasearch as algoliaSearch } from 'algoliasearch';

const WF_API_KEY = process.env.WF_API_KEY;
const WF_COLLECTION_ID = process.env.WF_COLLECTION_ID
const ALGOLIA_APP_ID = process.env.ALGOLIA_APP_ID;
const ALGOLIA_API_KEY = process.env.ALGOLIA_API_KEY;
const ALGOLIA_INDEX_NAME = process.env.ALGOLIA_INDEX_NAME;

if(!WF_API_KEY || !WF_COLLECTION_ID|| !ALGOLIA_APP_ID || !ALGOLIA_API_KEY || !ALGOLIA_INDEX_NAME) {
  console.error('Missing environment variables. Please set WF_API_KEY, WF_COLLECTION_ID, ALGOLIA_APP_ID, ALGOLIA_API_KEY, and ALGOLIA_INDEX_NAME.');
  process.exit(1);
}

const algolia = algoliaSearch(ALGOLIA_APP_ID, ALGOLIA_API_KEY);

async function getCMSItems(cmsid, apikey) {
    let results = [];
    let hasMore = true;
    let offset = 0;
    while (hasMore) {
        const response = await fetch(`https://api.webflow.com/v2/collections/${cmsid}/items/live?limit=100&offset=${offset}`, {
            headers: {
                'Authorization': `Bearer ${apikey}`
            }
        });
        const data = await response.json();
        results = results.concat(data.items);
        hasMore = data.pagination.total > offset + 100;
        offset += 100;
    }
    return results;
}

let items = await getCMSItems(WF_COLLECTION_ID, WF_API_KEY);
console.log(`Fetched ${items.length} items from Webflow CMS.`);

let requests = [];
items.forEach(item => {
    requests.push({
        action: 'updateObject', 
        body: {
            objectID: item.id,
            name: item.fieldData.name,
            slug: item.fieldData.slug,
            body: item.fieldData.body,
            published: new Date(item.lastPublished).getTime(),
            // could also include lastUpdated
        }
    });
});

let algoliaResponse = await algolia.batch({
    indexName: ALGOLIA_INDEX_NAME,
    batchWriteParams: {
        requests
    }  
});

console.log('Done with inserts, check response to be sure.');