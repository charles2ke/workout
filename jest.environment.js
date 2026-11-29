"use strict";

const { TestEnvironment } = require("jest-environment-jsdom");

// jsdom 21+ makes window.location unforgeable, so tests can no longer stub it.
// Expose the JSDOM instance so they can use its supported reconfigure() API
// to load the page from another origin instead.
module.exports = class JsdomEnvironment extends TestEnvironment {
  constructor(config, context) {
    super(config, context);
    this.global.jsdom = this.dom;
  }
};
