# Step 27 – Who a turn is for

Visitors who signed in to the shop chat on their own server (`account`, port 3002), which accepts only the shop login's tokens (`idps: shop-login`, `auths`). The token makes the turn's **principal**: who the person is, their email, and how certain that is (`verified: token`). The chatbot offers the `my-orders` skill only where that holds (`skills[].when`), and its tool, `look_up_my_order`, looks up orders of the person of the turn (`currentChatbotTurn().principal`), never of an email the model passes. A session belongs to who started it.

```sh
SHOP_LOGIN_SECRET=<secret shared with the shop login> yarn step:27
curl -X POST localhost:3001/shop/conversation                                        # anonymous: help center only
curl -X POST localhost:3002/my-shop/conversation -H "Authorization: Bearer <token>"  # signed in: and their orders
```

Tutorial: https://3flows.github.io/intelligence-docs/docs/tutorial/who-a-turn-is-for
