/* ============================================================================
 * COMPONENT: Client side Javascript
 * FILE:      autoDemo.js
 * ============================================================================
 * 
 * DESCRIPTION:
 * Handle user interaction of page basepage.html for automated demo, which is styled by IntMath.css
 * Automated demo has several segments, typically, and is voiced by a mp3 file. 
 * Each page wanting an autodemo creates a script with the element, the action, when it should
 * occur etc.  This file executes that script so the actions sync up with users voice.
 * It explains how to use the page and is not interactive,  in that once user launches demo via
 * green go button, it executes to completion.
 * 
 * DEPENDENCIES:
 * - Backend:  Django HTML, Static files served over cloud service such as Cloudflare
 * 
 * ARCHITECTURE NOTES:
 *
 * There is no jquery or bootstrap dependency, we do use a "sugar" file that has 
 *    the parts of those libraries we need but uses native HTML/JS:  jqBS-shorthand.js
 * 
 * FIRST PRODUCTION VERSION: 2026-06-07
 * AUTHOR:     C. DeMeyer (with Gemini AI assist)
 * ============================================================================
 */
'use strict'
// fix action item where constantly instantiating AudioContext without closing.  Here we reuse and resume
// Keep this outside the class. It is shared across ALL instances.
let globalAudioCtx = null; 

function getAudioContext() {
  // Check if the browser supports either standard or webkit audio
  //AudioContext is a property of the global window that holds a reference to a contructor
  //function.  In JS, can use new on a variable and it follows the reference to the constructor
  //Safari converted window.webkitAudioContext to standard window.AudioContext years ago so no need to 
  // support old Safari versions
  const AudioContextClass = window.AudioContext;
  
  // If neither exists, throw an error so your catch block can alert the user
  if (!AudioContextClass) {
    throw new Error('Web Audio API not supported');
  }

  // Reuse the single instance on the class
  if (!globalAudioCtx) {
    globalAudioCtx = new AudioContextClass();
  }
  
  // Auto-wake if suspended by browser autoplay policies
  if (globalAudioCtx.state === 'suspended') {
    globalAudioCtx.resume();
  }
  
  return globalAudioCtx;
}
	
class AutoDemo {
	constructor(multiSegScript) {
		this.fullScript = multiSegScript;
		this.currSeg = 0;  // counts up from 0 even though user things first segment is 1
		this.helpAudio;
		this.eventLoopPtrs = [];
		this.userStopRequest = false;
		this.annotateInd = 0;  // keep track of number of annotated items so to undo them if user abort
	}
	//------------------------------------------------------------------------------------
	// Refactored to remove jQuery/Bootstrap, using custom '$' helper
	prepDemoControls() {
		let $startBtn = $("#startAutoDemo");
		if ($startBtn) $startBtn.style.display = 'none';
		let $clickCursor = $('#clickHereCursor');
		if ($clickCursor) $clickCursor.classList.add('userHitPlay');
		if ($startBtn) $startBtn.style.animation = 'none';

		let $demoCtls = $('#autoDemoCtls');
		if ($demoCtls) $demoCtls.style.display = 'inline-block';

		let $totalSeg = $('#totalSeg');
		if ($totalSeg) $totalSeg.textContent = '/' + this.fullScript.length;

		if (this.fullScript.length > 1) {
			let $segNum = $('#segNum');
			if ($segNum) {
				// Reset to just the first option so duplicates aren't appended
        		$segNum.innerHTML = '<option value="1">1</option>'; 

				for (var i = 1; i < this.fullScript.length; i++) {
					let newVal = (i + 1).toString();
					let newOption = document.createElement('option');
					newOption.value = newVal;
					newOption.textContent = newVal;
					$segNum.appendChild(newOption);
				}
			}
		}
		this.setCurrSeg(0);
		let $stopBtn = $('#stopSegment');
		if ($stopBtn) $stopBtn.disable();
	}
	//------------------------------------------------------------------------------------
	// currSeg is an array index starting from 0, even though user sees first segment as starting at 1
	setCurrSeg(newCurrSeg) {
		// currSeg is like an array, starts at 0 but when presented to user, add 1 so first segment is "1"
		if (!isNaN(parseFloat(newCurrSeg)) && isFinite(newCurrSeg)) {
			let temp = newCurrSeg;  /*array indexes from 0 therefore currSeg starts at 0, user sees 'currSeg' start at 1 */
			if ((temp >= 0) && (temp <= (this.fullScript.length - 1))) {
				this.currSeg = temp;
				let $segNumInput = $('#segNum');
				if ($segNumInput) $segNumInput.value = (this.currSeg + 1).toString();
			}
		}
		let newLabel = this.fullScript[this.currSeg].segmentName;
		let $segName = $('#segName');
		if ($segName) $segName.innerHTML = '<b>' + newLabel + '</b>';
	}
	
	getCurrSeg() {
		return this.currSeg;
	}
	//------------------------------------------------------------------------------------
	stopThisSegment(killTheAutoDemoCtlBox = true) {
		//stays on same segment in case want to replay.  if used via dismiss.  whole control box is destroyed.
		this.userStopRequest = true;
		this.eventLoopPtrs.forEach(timedEvent => clearTimeout(timedEvent));
		this.eventLoopPtrs = [];
		// Cleanly kill the active buffer source node audio
	    if (this.helpAudio) {
	        try {
	            this.helpAudio.stop(0);
	        } catch(e) {
	            // Protects against a crash if the audio naturally finished a millisecond ago
	        }
	    }

		// if there are any annotated elements, remove the annotation
		if (this.annotateInd > 0) {
			this.removeAllAnnotateElement(this.annotateInd);
		}
		let $stopBtn = $('#stopSegment');
		if ($stopBtn) $stopBtn.disable();
		let $playBtn = $('#playSegment');
		if ($playBtn) $playBtn.enable();

		if (killTheAutoDemoCtlBox) {
			let $startBtn = $("#startAutoDemo");
			if ($startBtn) {
				$startBtn.style.display = 'block';
				$startBtn.style.opacity = '1';
			}
			let $demoCtls = $('#autoDemoCtls');
			if ($demoCtls) $demoCtls.style.display = 'none';
			let $clickCursor = $('#clickHereCursor');
			if ($clickCursor) $clickCursor.classList.remove('userHitPlay');
		}
	}
	//------------------------------------------------------------------------------------
	segmentOverCleanup() {
		if (!this.userStopRequest) {
			//user did not abort autodemo
			let currSeg = this.getCurrSeg();
			(currSeg >= (this.fullScript.length - 1))?this.setCurrSeg(0):this.setCurrSeg(currSeg + 1);
		}
		let $playBtn = $('#playSegment');
		if ($playBtn) $playBtn.enable();
		let $stopBtn = $('#stopSegment');
		if ($stopBtn) $stopBtn.disable();

		this.removeActOnElement();

		// Updated to remove ModalWindow dependency for pure JS.  modal window used in some autodemos
		if (typeof this.ModalWindow !== 'undefined' && this.ModalWindow) {
			this.ModalWindow.close();
		}
		let $clickCursor = $('#clickHereCursor');
		if ($clickCursor) $clickCursor.classList.remove('userHitPlay');
	}
	//------------------------------------------------------------------------------------
	async playAudio(segmentParams) {
		let context;
		try {
			context = getAudioContext();
			//  Mobile Safari Edge Case Fix: 
			// Force-await the synchronous resumption to lock the browser state in place.
			// .resume returns promise and most browsers wait synchronously, not all
			if (context.state === 'suspended') {
				await context.resume().catch(err => {
					console.error("AudioContext resumption failed or timed out:", err);
				});
			}
		} catch (e) {
			alert('Web Audio API is not supported');
			return;
		}

		let audioURLKey = segmentParams.filenameURL;
		let thisObj = this;

		const response = await fetch('/getDynamicFilename/?fileKey=' + audioURLKey);
		if (response.ok) {
			const data = await response.json();
			const audioURL = data.url;

			let spinnerEl = document.getElementById('spinner');
			if (spinnerEl) spinnerEl.classList.add("show");

			try {
				const audioFileResponse = await fetch(audioURL);
				// Check if the response failed (like a 401)
			    if (!audioFileResponse.ok) {
			        // Read the custom text message returned by your Cloudflare Worker
			        const errorText = await audioFileResponse.text();
			        
			        console.error(`AutoDemo audio fetch failed with status ${audioFileResponse.status}: ${errorText}`);
			        throw new Error(`Network error: ${errorText}`);
			    }

				const rawBlob = await audioFileResponse.blob();
				if (spinnerEl) spinnerEl.classList.remove("show");

				const arrayBuffer = await rawBlob.arrayBuffer();
				// Modern Promise-based syntax for decoding audio data
				const decodedBuffer = await context.decodeAudioData(arrayBuffer);
				
				//If an audio segment is already playing, stop it cleanly first
				if (thisObj.helpAudio) {
				    try {
				        thisObj.helpAudio.stop();
				    } catch(e) {
				        // Safe catch: throws if the audio had already naturally ended
				    }
				}
				thisObj.helpAudio = context.createBufferSource();
				thisObj.helpAudio.buffer = decodedBuffer;
				// Capture a permanent local reference to this specific node
				const sourceNode = thisObj.helpAudio; 
				thisObj.helpAudio.connect(context.destination);
				thisObj.helpAudio.start(0);
				thisObj.helpAudio.onended = () => {
					 // Ensure we only clean up if this node is still the active one
    				if (thisObj.helpAudio === sourceNode) {
						thisObj.segmentOverCleanup();
					}
				};
			} catch (e) {
				if (spinnerEl) spinnerEl.classList.remove("show");
				alert("Audio error: " + e);
			}
		}
	}
	//------------------------------------------------------------------------------------
	// make annotation on an element of the page. Cant just change border or add border, that changes the element itself and 
	// can make an input element look like a label 
	annotateElement(param, ind) {
		let targetEl = document.getElementById(param.element);
		if (!targetEl) return;

		// Replacement for jQuery .offset() using native viewport geometry calculations
		const rect = targetEl.getBoundingClientRect();
		const locEl = {
			top: rect.top + window.scrollY,
			left: rect.left + window.scrollX
		};

		const MARGIN = 10; // this is the only way to set the logical size of the canvas. The physical size of canvas is set in css 
		let currentID = 'annotateElement' + ind; // so multiple annotations get unique ID 

		// Created using native standard elements instead of raw template string injection strings
		let newCanvas = document.createElement('canvas');
		newCanvas.id = currentID;
		newCanvas.width = 70;
		newCanvas.height = 40;

		let topOffsetStr = Math.round(locEl.top - MARGIN).toString() + 'px';
		let leftOffsetStr = Math.round(locEl.left - MARGIN).toString() + 'px';

		// Native styling properties updates directly
		newCanvas.style.position = 'absolute';
		newCanvas.style.top = topOffsetStr;
		newCanvas.style.left = leftOffsetStr;
		newCanvas.style.zIndex = '10000'; // will make sure the annotation is on top of other elements 

		document.body.appendChild(newCanvas); // ensure the new little canvas was added properly, else this will fail 

		let newCanvasCtx = newCanvas.getContext('2d');
		newCanvasCtx.beginPath();
		newCanvasCtx.lineWidth = 2.0;
		newCanvasCtx.strokeStyle = param.color;

		// put circle annotation in canvas 
		newCanvasCtx.arc(20, 20, 20, 0, 2 * Math.PI);
		newCanvasCtx.stroke();
		newCanvasCtx.closePath();
	}

	// go through all possible indices before this one and try to remove any canvases used to annotate 
	removeAllAnnotateElement(ind) {
		for (let i = 0; i <= ind; i++) {
			// yes, we are trying to knock out alot of canvases that don't exist but no harm in that with native DOM checks
			let currentEl = document.getElementById('annotateElement' + i);
			if (currentEl) {
				currentEl.remove();
			}
		}
	}
	//------------------------------------------------------------------------------------
	// fake cursor to DOM element and allow focus/click on that element. 
	actOnElement(param) {
		// pull out the special demo cursor icon and place on proper location 
		let demoCursor = $('#demoCursorID');
		if (demoCursor) demoCursor.style.display = "block";

		let targetEl = $(param.element);
		if (!targetEl) return;

		// Native bounding box tracking offsets replacement
		const rect = targetEl.getBoundingClientRect();
		const locEl = {
			top: rect.top + window.scrollY,
			left: rect.left + window.scrollX
		};

		// using tranform, we don't need integer number of pixels 
		let leftPos = locEl.left - param.offset.x;
		let topPos = locEl.top + param.offset.y;

		// since we turn on/off the cursor for now, no smooth transition for now... 
		if (demoCursor) {
			demoCursor.style.left = leftPos + 'px';
			demoCursor.style.top = topPos + 'px';
		}

		if ("focus" == param.action) {
			// focus shows off what it looks like when user clicks on input element 
			targetEl.focus();
		} else if ("click" == param.action) {
			// Invokes fixed click routine (triggers real clicks)
			targetEl.click();
		}
		// else its do nothing or unimplemented 
	}
	
	// remove the big fake cursor 
	removeActOnElement(param = null) {
		// get rid of demo cursor ID 
		let demoCursor = $('#demoCursorID');
		if (demoCursor) demoCursor.style.display = "none";

		// remove focus on element, will do nothing if not in focus 
		if (null !== param) {
			let targetEl = document.querySelector(param.element);
			if (targetEl && 'undefined' !== typeof param.action) {
				if ('focus' == param.action) {
					targetEl.blur();
				} else if ('click' == param.action) {
					// delayed action click 
					targetEl.click();
				}
				// else do nothing 
			}
		}
	}
	//------------------------------------------------------------------------------------
	// we can't create a click event on a link that will bring up a modal, need to show modal explicitely 
	showModal(param) {
		let currID = param.element;
		let modalEl = document.getElementById(currID);

		if (modalEl) { // item exists 
			this.ModalWindow = modalEl; // save so we can hide it later 

			// Framework-free replacement: utilizes native HTML5 dialog show methods cleanly
			if (typeof modalEl.showModal === 'function') {
				modalEl.showModal();
			} else if (typeof modalEl.show === 'function') {
				modalEl.show();
			} else {
				modalEl.style.display = 'block';
			}
		} else {
			console.log('FAILURE in showModal, element #' + currID + ' was not found in the DOM.');
		}
	}
	changeSubtopicsOnIntroPage(param = null) {
		// idToGo is the text we want to replace temporarily for demo 
		// NEED TO save the old stuff here and put it back when done 
		let $container = $('#' + param.idToGo);
		if (!$container) return;

		this.oldText = $container.innerHTML;
		// get rid of old text and put up the new fake subtopics 
		let fakeSubtopics = '<ul class="nav flex-column">' +
			'<p id="headerForSubtopics"> Subtopics </p>' +
			'<li class="nav-item">' +
			'<a class="nav-link" id="firstFakePage">' + '1. Introduction' + '</a>' +
			'</li>' +
			'<li class="nav-item">' +
			'<a class="nav-link" id="secondFakePage">' + "2. HEEEELP! I'm lost" + '</a>' +
			'</li>' +
			'<li class="nav-item">' +
			'<a class="nav-link" id="thirdFakePage">' + "3. Hey, I'm getting this" + '</a>' +
			'</li>' +
			'<li class="nav-item">' +
			'<a class="nav-link" id="fourthFakePage">' + '4. Summary' + '</a>' +
			'</li>' +
			'</ul>';

		$container.innerHTML = '';
		$container.insertAdjacentHTML('beforeend', fakeSubtopics);
	}

	revertSubtopicsOnIntroPage(param = null) {
		// idToGo is the text we want to replace temporarily for demo 
		let $container = $('#' + param.idToGo);
		if ($container) {
			$container.innerHTML = '';
			$container.insertAdjacentHTML('beforeend', this.oldText);
		}
	}

	//------------------------------------------------------------------------------------
	changeValOnSliderElement(param = null) {
		// The user is able to click on various points of slider and change value but have to fake it for demo 
		// pull out the special demo cursor icon and place on proper location 
		let $demoCursor = $('#demoCursorID');
		if ($demoCursor) $demoCursor.style.display = "block";

		let targetEl = document.getElementById(param.element);
		if (!targetEl) return;

		let rect = targetEl.getBoundingClientRect();
		let locEl = {
			top: rect.top + window.scrollY,
			left: rect.left + window.scrollX
		};

		let leftPos = locEl.left - param.offset.x;
		let topPos = locEl.top + param.offset.y;

		if ($demoCursor) {
			$demoCursor.style.left = leftPos + 'px';
			$demoCursor.style.top = topPos + 'px';
		}

		// change the value on slider 
		targetEl.value = param.value;

		// now fire off an event to be detected onchange 
		// Native syntax dispatch tracking wrapper replaces jQuery .trigger()
		let changeEvent = new Event('input', { bubbles: true });
		targetEl.dispatchEvent(changeEvent);
	}

	//**************************************** 
	// play specified segment of the script 
	//****************************************

	// So audio generally starts first and is longer than the cursor demo.  So we start audio, then wait segment.headStartForAudioMillisec
	// and start the timed cursor demo	
	async doTheSegmentAction(activity, nextItemBeginTime, annotatedInd) {
		let temp;
		let thisObj = this;
		let anIndex = annotatedInd;
		let nextItemStartTime = nextItemBeginTime;
		switch (activity.segmentActivity) {
			case ("PLAY_AUDIO"):
				// PLAY_AUDIO, assume we start this first with no delay
				await this.playAudio(activity.segmentParams);
				break;
			case ("ACT_ON_ELEMENT"):
				// ACT_ON_ELEMENT
				//console.log('about to act on element with time ' + nextItemStartTime + 'for activity ' + activity.segmentParams.element);
				temp = setTimeout(function() {
					// setTimeout thinks 'this' is Window and not the instantiation of AutoDemo, must tell it explicitely
					thisObj.actOnElement(activity.segmentParams);
				}, nextItemStartTime);
				nextItemStartTime = nextItemStartTime + activity.segmentParams.waitTimeMillisec;
				//console.log('next item starttime updated to ' + nextItemStartTime);
				this.eventLoopPtrs.push(temp);
				break;
			case ("ANNOTATE_ELEMENT"):
				// ANNOTATE element on page
				temp = setTimeout(function() {
					// setTimeout thinks 'this' is Window and not the instantiation of AutoDemo, must tell it explicitely
					thisObj.annotateElement(activity.segmentParams, anIndex);
				}, nextItemStartTime);
				nextItemStartTime = nextItemStartTime + activity.segmentParams.waitTimeMillisec;
				this.eventLoopPtrs.push(temp);
				anIndex = anIndex + 1;
				break
			case ("REMOVE_ALL_ANNOTATE_ELEMENT"):
				// delete all ANNOTATE elements on page, since we had to add little canvases
				temp = setTimeout(function() {
					// setTimeout thinks 'this' is Window and not the instantiation of AutoDemo, must tell it explicitely
					thisObj.removeAllAnnotateElement(anIndex);
					anIndex = 0; // they are all gone now
				}, nextItemStartTime);
				nextItemStartTime = nextItemStartTime + activity.segmentParams.waitTimeMillisec;
				this.eventLoopPtrs.push(temp);
				break
			case ("REMOVE_ACT_ON_ELEMENT"):
				// remove cursor from screen,  REMOVE_ACT_ON_ELEMENT
				temp = setTimeout(function() {
					// setTimeout thinks 'this' is Window and not the instantiation of AutoDemo, must tell it explicitely
					thisObj.removeActOnElement(activity.segmentParams);
				}, nextItemStartTime);
				nextItemStartTime = nextItemStartTime + activity.segmentParams.waitTimeMillisec;
				this.eventLoopPtrs.push(temp);
				break
			case ("SHOW_MODAL"):
				// show a modal window, unfortunately, item.click doesn't work for such things
				temp = setTimeout(function() {
					// setTimeout thinks 'this' is Window and not the instantiation of AutoDemo, must tell it explicitely
					thisObj.showModal(activity.segmentParams);
				}, nextItemStartTime);
				nextItemStartTime = nextItemStartTime + activity.segmentParams.waitTimeMillisec;
				this.eventLoopPtrs.push(temp);
				break
			case ("CHANGE_ELEMENT_VALUE"):
				// change value of an element
				temp = setTimeout(function() {
					// setTimeout thinks 'this' is Window and not the instantiation of AutoDemo, must tell it explicitely
					thisObj.changeValOnSliderElement(activity.segmentParams);
				}, nextItemStartTime);
				nextItemStartTime = nextItemStartTime + activity.segmentParams.waitTimeMillisec;
				this.eventLoopPtrs.push(temp);
				break
			case ("FAKE_SUBTOPICS"):
				// change subtopics to a dummy in intro to site						
				temp = setTimeout(function() {
					// setTimeout thinks 'this' is Window and not the instantiation of AutoDemo, must tell it explicitely
					thisObj.changeSubtopicsOnIntroPage(activity.segmentParams);
				}, nextItemStartTime);
				nextItemStartTime = nextItemStartTime + activity.segmentParams.waitTimeMillisec;
				this.eventLoopPtrs.push(temp);
				break;
			case ("REMOVE_FAKE_SUBTOPICS"):
				// change dummy subtopics out to what it was originally					
				temp = setTimeout(function() {
					// setTimeout thinks 'this' is Window and not the instantiation of AutoDemo, must tell it explicitely
					thisObj.revertSubtopicsOnIntroPage(activity.segmentParams);
				}, nextItemStartTime);
				nextItemStartTime = nextItemStartTime + activity.segmentParams.waitTimeMillisec;
				this.eventLoopPtrs.push(temp);
				break;

			default:
				console.error('SW error in autoDemo switch stmt, switch select value was ' + activity.segmentActivity);
				break;
		} // end of switch stmt
		return [nextItemStartTime, anIndex];
	}
	//------------------------------------------------------------------------------------
	async startDemo() {
		let currSeg = this.getCurrSeg();
		let $stopBtn = $('#stopSegment');
		let $clickCursor = $('#clickHereCursor');
		//we disable play button immediately after it is hit to prevent double launching autodemo
		if ($stopBtn) $stopBtn.enable();

		if ($clickCursor) $clickCursor.classList.remove('userHitPlay');

		if ((currSeg >= 0) && (currSeg <= this.fullScript.length)) {
			let segment = this.fullScript[currSeg];
			this.userStopRequest = false;
			let nextItemBeginTime = segment.headStartForAudioMillisec;
			this.annotateInd = 0;

			for (const activity of segment.segmentActivities) {
				if (!this.userStopRequest) {
					[nextItemBeginTime, this.annotateInd] = await this.doTheSegmentAction(activity, nextItemBeginTime, this.annotateInd);
				} else {
					break; // cleanly exit the loop immediately if stopped
				}
			}
		} else {
			console.error('Coding Error, incorrect segment number called out in startDemo of ' + currSeg);
		}
	}
}

//------------------------------------------------------------------------------------
//                               Work with canvas
//------------------------------------------------------------------------------------
class AutoDemoWithCanvas extends AutoDemo {
	constructor(multiSegScript, stringIDOfCanvas) {
		super(multiSegScript);
		this.canvasID = '#' + stringIDOfCanvas;
		let ctxDemoCanvas = this.getDemoCtx(this.canvasID);
		this.backgroundPlot = ctxDemoCanvas.ctx.getImageData(0, 0, ctxDemoCanvas.width, ctxDemoCanvas.height);
	}

	//************* 
	// Handle all canvas related activities 
	//************* 
	getDemoCtx() {
		let ctxDemoCanvas;
		// Native selector replacements instead of jQuery array collections
		let demoCanvas = document.querySelector(this.canvasID);

		if (demoCanvas) {
			ctxDemoCanvas = demoCanvas.getContext('2d');
		} else {
			console.error('Cannot obtain demo canvas context in getDemoCtx under autoDemo.js');
		}
		return { ctx: ctxDemoCanvas, width: demoCanvas ? demoCanvas.width : 0, height: demoCanvas ? demoCanvas.height : 0 };
	}
	//------------------------------------------------------------------------------------
	drawAnnotation(segmentParams) {
		let ctxDemoCanvas = this.getDemoCtx().ctx;
		if (!ctxDemoCanvas) return;
		ctxDemoCanvas.beginPath();
		ctxDemoCanvas.lineWidth = 3.0;
		ctxDemoCanvas.strokeStyle = segmentParams.color;
		ctxDemoCanvas.arc(segmentParams.circleCenter.x, segmentParams.circleCenter.y, segmentParams.circleCenter.radius, 0, Math.PI * 2, true);
		ctxDemoCanvas.stroke();
	}
	//------------------------------------------------------------------------------------
	segmentOverCleanup() {
		let ctxDemoCanvas = this.getDemoCtx();
		if (ctxDemoCanvas.ctx) {
			ctxDemoCanvas.ctx.putImageData(this.backgroundPlot, 0, 0);
		}
		super.segmentOverCleanup();

		let canvasEl = document.querySelector(this.canvasID);
		if (canvasEl) {
			canvasEl.style.zIndex = '-1';
		}
	}
	//------------------------------------------------------------------------------------
	moveCursorImgOnCanvas(segmentParams) {
		let $demoCursor = $('#demoCursorID');
		if ($demoCursor) $demoCursor.style.display = "block";

		// Finds dynamic layout container natively
		const canvas = segmentParams.canvas;
		if (!canvas) return;
		const rect = canvas.getBoundingClientRect();
		const CURSOR_DIM = 40;

		const scaleX = rect.width / canvas.width;
		const scaleY = rect.height / canvas.height;

		const xyPt = segmentParams.xyCoord;
		const screenX = rect.left + window.scrollX + (xyPt.x * scaleX) - CURSOR_DIM;
		const screenY = rect.top + window.scrollY + (xyPt.y * scaleY);

		if ($demoCursor) {
			$demoCursor.style.left = screenX + 'px';
			$demoCursor.style.top = screenY + 'px';
		}
   
        let clickCanvasPt = null;
		if (segmentParams.eventType === "pointerdown"){
			//When we want to measure time precisely, need this eventtype
			clickCanvasPt = new CustomEvent('pointerdown', { detail: { xVal: xyPt.x, yVal: xyPt.y }, bubbles: true });
		} else {
			//default is "click" event
			clickCanvasPt = new CustomEvent('click', { detail: { xVal: xyPt.x, yVal: xyPt.y }, bubbles: true });
		}
		segmentParams.canvas.dispatchEvent(clickCanvasPt);
	}
	//------------------------------------------------------------------------------------
	async doTheSegmentAction(activity, nextItemBeginTime, annotatedInd) {
		let temp;
		let thisObj = this;
		let anIndex = annotatedInd;
		let nextItemStartTime = nextItemBeginTime;
		let ctxDemoCanvas = this.getDemoCtx();

		let annotatePlot = ctxDemoCanvas.ctx ? ctxDemoCanvas.ctx.getImageData(0, 0, ctxDemoCanvas.width, ctxDemoCanvas.height) : null;

		let canvasEl = document.querySelector(this.canvasID);
		if (canvasEl) {
			canvasEl.style.zIndex = '100';
		}

		switch (activity.segmentActivity) {
			case ("CLICK_ON_CANVAS"):
				temp = setTimeout(function() {
					if (ctxDemoCanvas.ctx) {
						ctxDemoCanvas.ctx.putImageData(annotatePlot, 0, 0);
					}
					thisObj.moveCursorImgOnCanvas(activity.segmentParams);
				}, nextItemStartTime);
				nextItemStartTime = nextItemStartTime + activity.segmentParams.waitTimeMillisec;
				this.eventLoopPtrs.push(temp);
				break;

			case ("ANNOTATION"):
				temp = setTimeout(function() {
					thisObj.drawAnnotation(activity.segmentParams);
					if (ctxDemoCanvas.ctx) {
						annotatePlot = ctxDemoCanvas.ctx.getImageData(0, 0, ctxDemoCanvas.width, ctxDemoCanvas.height);
					}
				}, nextItemStartTime);
				nextItemStartTime = nextItemStartTime + activity.segmentParams.waitTimeMillisec;
				this.eventLoopPtrs.push(temp);
				break;

			case ("REMOVE_LAST_CANVAS_ANNOTATION"):
				temp = setTimeout(function() {
					if (ctxDemoCanvas.ctx) {
						ctxDemoCanvas.ctx.putImageData(annotatePlot, 0, 0);
					}
				}, nextItemStartTime);
				nextItemStartTime = nextItemStartTime + activity.segmentParams.waitTimeMillisec;
				this.eventLoopPtrs.push(temp);
				break;

			default:
				[nextItemStartTime, anIndex] = await super.doTheSegmentAction(activity, nextItemBeginTime, annotatedInd);
				break;
		}
		return [nextItemStartTime, anIndex];
	}
}

