/**
 * Search My Vacation (SMV) — Google Feedback Form -> Testimonials Webhook
 * R1.5.6.1 Milestone 3 (EPIC 6.2)
 *
 * Setup:
 * 1. Open your Google Feedback Form -> Extensions -> Apps Script.
 * 2. Paste this script and update WEBHOOK_URL & WEBHOOK_SECRET (Script Properties or constants below).
 * 3. In Apps Script Triggers, add an "On form submit" trigger calling `onFormSubmit`.
 */

var SMV_WEBHOOK_URL = "https://www.searchmyvacation.com/api/webhooks/testimonials";
var SMV_WEBHOOK_SECRET = "REPLACE_WITH_TESTIMONIALS_WEBHOOK_SECRET";

function onFormSubmit(e) {
  if (!e || !e.response) return;

  var formResponse = e.response;
  var responseId = "gform_" + formResponse.getId();
  var itemResponses = formResponse.getItemResponses();

  var authorName = "";
  var authorEmail = formResponse.getRespondentEmail() || "";
  var destinationOrTrip = "";
  var rating = 5;
  var reviewText = "";

  for (var i = 0; i < itemResponses.length; i++) {
    var item = itemResponses[i];
    var title = String(item.getItem().getTitle() || "").toLowerCase();
    var answer = item.getResponse();

    if (!answer) continue;
    var val = Array.isArray(answer) ? answer.join(", ") : String(answer).trim();

    if (title.indexOf("name") !== -1 && !authorName) {
      authorName = val;
    } else if (title.indexOf("email") !== -1 && !authorEmail) {
      authorEmail = val;
    } else if (title.indexOf("destination") !== -1 || title.indexOf("trip") !== -1 || title.indexOf("place") !== -1) {
      destinationOrTrip = val;
    } else if (title.indexOf("rating") !== -1 || title.indexOf("star") !== -1 || title.indexOf("score") !== -1) {
      var parsed = parseInt(val, 10);
      if (!isNaN(parsed) && parsed >= 1 && parsed <= 5) {
        rating = parsed;
      }
    } else if (title.indexOf("review") !== -1 || title.indexOf("feedback") !== -1 || title.indexOf("experience") !== -1 || title.indexOf("comment") !== -1) {
      reviewText = val;
    }
  }

  if (!authorName) authorName = "SMV Traveler";
  if (!reviewText) return;

  var payload = {
    response_id: responseId,
    author_name: authorName,
    author_email: authorEmail || null,
    destination_or_trip: destinationOrTrip || null,
    rating: rating,
    review_text: reviewText
  };

  UrlFetchApp.fetch(SMV_WEBHOOK_URL, {
    method: "post",
    contentType: "application/json",
    headers: {
      "x-smv-webhook-secret": SMV_WEBHOOK_SECRET
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
}
