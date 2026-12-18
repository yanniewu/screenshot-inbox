# Labeling Rubric

Ground-truth rules for labeling the eval screenshots (`eval/labels.json`). Every screenshot gets one **category**, one **intent**, and an optional `ambiguous` flag. These definitions mirror the classifier prompt in `lib/analyze.ts`. If you change one, change the other and re-label.

## Two independent questions

1. **Category:** what is the screenshot *about*? (the main subject)
2. **Intent:** what will the person most likely *do next* with it?

Decide them separately. Intent follows the likely next action, not the category.

## Categories

| Category | Use for | Not for |
|---|---|---|
| **food** | Restaurants, cafes, bars, recipes, dishes, menus, grocery products to buy | Non-food products (shopping) |
| **shopping** | Anything to buy or consider buying: products, gear, gadgets, clothing, apps or software to try. Includes reviews, listings with prices, carts, orders, sales, coupons | Restaurants or dishes (food) |
| **travel** | Destinations, hotels, flights, itineraries, trip planning, sightseeing spots | A single restaurant inside a trip plan (food) |
| **activity** | Things to do or practice on your own schedule: hikes, workouts, classes, hobbies, DIY projects, skills to learn, and interactive lessons, simulators, or tutorial videos that teach a skill | Anything with a fixed date, time, or ticket (event), tools or utilities you use to make something else (other) |
| **event** | Happens at a specific date and time: concerts, shows, festivals, meetups, ticketed events | Open-ended things you can do any day (activity) |
| **media** | Movies, TV, music, games, videos, podcasts, memes, music and text meant to be read: news, blog posts, essays, threads, documentation | Product reviews (shopping) |
| **other** | Tools and resources you bookmark to use later in your own work (design and creative tools, generators, component or effects libraries, software), plus conversations, settings, receipts, and personal information, and anything that doesn't fit the other categories | Use only as a last resort |

## Intents

| Intent | Meaning | Typical pairing |
|---|---|---|
| **visit** | Go to a place | travel, a place like a museum, restaurant, or something to look at. |
| **buy** | Purchase something | shopping |
| **try** | Sample or experience: cook or eat a dish, test a product or app, listen to music, play a game | food (recipes), shopping (apps), media (music, games) |
| **do** | Take part in an activity, event, or task | activity, event |
| **watch** | Watch a video, show, or film | media |
| **read** | Read an article or text | media (articles, threads, memes) |

## Tie-breakers (apply in order)

1. **Subject beats source.** An Instagram post about a ramen shop is *food*, not "social media." Label by what it shows, never the app.
2. **Fixed time means event.** If you would have to show up at a specific date and time, it is *event*. If you could do it any day, it is *activity*.
3. **The specific thing beats the container.** A restaurant in a travel guide is *food*. A full itinerary or list of destinations is *travel*.
4. **Food means the person wants to eat or try it.** Food screenshots are about something to eat, drink, cook, or buy to eat. Content about food or restaurants that is meant to be watched or read is media, not food. A documentary about a restaurant is media/watch. An article on Michelin-starred restaurants is media/read. A review of a specific restaurant you could visit is still food/visit; a general feature, ranking article, or film about the food world is media.
5. **Price plus a way to buy means shopping/buy.** A product review with no price is still *shopping*, with intent *buy* unless the person is clearly just reading it (then *read*).
6. **Recipes and restaurants split by intent.** A recipe is *food/try*. A restaurant is *food/visit*.
7. **Text to read is media/read.** News, essays, threads, and docs are *media/read*. Videos and films are *media/watch*. Music and games are *media/try*.
8. **Tool vs activity: teaches or provides?** If the site teaches or guides you (lessons, steps, a simulator with goals), it is activity. If it gives you capability and leaves you to decide what to make (a generator, editor, effects playground, component library), it is other, with intent try. A reference page to read, such as documentation, is media/read.
9. **Skills and DIY are activity/do.** Tutorials for something you would physically do are *activity*, even if delivered as a video.
10. **Other still needs an intent.** Pick the closest one. If none fits, use `do` and set `ambiguous: true`.

## Ambiguous flag

Set `"ambiguous": true` when two reasonable labelers could disagree after applying the tie-breakers, or when you hesitated for more than a few seconds. Pick your best label anyway. Ambiguous screenshots are scored separately so they do not hide real model errors. If more than about 10% are ambiguous, the rubric needs a new tie-breaker. Add it here and re-label the affected screenshots.

## Labeling process

- Label from the gallery (`eval/gallery.html`) without looking at model output, to avoid anchoring.
- Label category first, then intent.
- Do not change a label after seeing the model's answer unless the rubric itself changes.