export const prerender = false;
import crypto from 'crypto';

import { algoliasearch as algoliaSearch } from 'algoliasearch';


export async function POST({ params, request, locals }) {

    const ALGOLIA_APP_ID = locals.runtime.env.ALGOLIA_APP_ID || process.env.ALGOLIA_APP_ID;
    const ALGOLIA_API_KEY = locals.runtime.env.ALGOLIA_API_KEY || process.env.ALGOLIA_API_KEY;
    const ALGOLIA_INDEX_NAME = locals.runtime.env.ALGOLIA_INDEX_NAME || process.env.ALGOLIA_INDEX_NAME;

    const WEBHOOK_PUBLISH_SECRET = locals.runtime.env.WEBHOOK_PUBLISH_SECRET || process.env.WEBHOOK_PUBLISH_SECRET;
    const WEBHOOK_UNPUBLISH_SECRET = locals.runtime.env.WEBHOOK_UNPUBLISH_SECRET || process.env.WEBHOOK_UNPUBLISH_SECRET;

    console.log('um just checking to see if im working');

    const body = await request.json();
    console.log('body', body);

    let wh_secret;
    let algoliaAction;

    // validate it's a trigger we handle
    if(body.triggerType !== 'collection_item_published' && body.triggerType !== 'collection_item_unpublished') {
        return new Response(JSON.stringify({ success: false, error: 'Invalid trigger type' }), { status: 400 });
    } else {
        if(body.triggerType === 'collection_item_published') {
            wh_secret = WEBHOOK_PUBLISH_SECRET;
            algoliaAction = 'updateObject';
        } else {
            wh_secret = WEBHOOK_UNPUBLISH_SECRET;
            algoliaAction = 'deleteObject';
        }
    }

    let ts = request.headers.get('x-webflow-timestamp');
    let sig = request.headers.get('x-webflow-signature');
    let isValid = verifyWebflowSignature(wh_secret, ts, JSON.stringify(body), sig);

    if(!isValid) {
        return new Response(JSON.stringify({ success: false, error: 'Invalid signature' }), { status: 400 });
    }

    console.log(`Valid webhook, send to Algolia with action ${algoliaAction}`);
    const algolia = algoliaSearch(ALGOLIA_APP_ID, ALGOLIA_API_KEY);

    let requests = [];
    if(algoliaAction === 'updateObject') {
        // when a CMS publish event is fired, it's an array
        body.payload.items.forEach(item => {
            requests.push({
                action: algoliaAction, 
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
    } else {
        // but a CMS unpublish event is just a single item
        requests.push({
            action: algoliaAction, 
            body: {
                objectID: body.payload.id
            }
        });
    }

    let algoliaResponse = await algolia.batch({
        indexName: ALGOLIA_INDEX_NAME,
        batchWriteParams: {
            requests
        }  
    });
    console.log('Algolia response', algoliaResponse);

    return new Response(JSON.stringify({ success: true }));
}

function verifyWebflowSignature(clientSecret, timestamp, requestBody, providedSignature) {
  try {
    const requestTimestamp = parseInt(timestamp, 10);
    const data = `${requestTimestamp}:${requestBody}`;
    const hash = crypto.createHmac('sha256', clientSecret)
                      .update(data)
                      .digest('hex');
    if (!crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(providedSignature, 'hex'))) {
      throw new Error('Invalid signature');
    }
    const currentTime = Date.now();
    if (currentTime - requestTimestamp > 300000) { // 5 minutes in milliseconds
      throw new Error('Request is older than 5 minutes');
    }
    return true; // The request is valid
  } catch (err) {
    console.error(`Error verifying signature: ${err.message}`);
    return false;
  }
}