-- Which browser a device's key was made in: the id in its "signed in here
-- before" cookie. Safari deletes stored keys after a week without a visit, and
-- keeps that cookie, so the same phone can be recognised.
alter table devices add column browser text;
