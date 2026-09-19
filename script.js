// Hum PDF.js use kar rahe hain taaki browser mein PDF ko read, render
// aur uske pages aur text ko JavaScript se access kar sakein.

// import PDF.js.

//     "import" is JavaScript module syntax.

//     "*" means:
//     import all the exported functionality from PDF.js.

//     "as pdfjsLib" means:
//     collect those exports under the name pdfjsLib.

//     So later we can use things like:

//     pdfjsLib.getDocument(...)

//     pdfjsLib is OUR chosen variable/name.
//     getDocument() is provided by PDF.js.


import * as pdfjslib
    from "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.min.mjs";


/*
    PDF.js PDF parsing ke liye Web Worker use karta hai.

    Worker ko ek helper/background thread ki tarah samajh sakte hain
    jo heavy PDF processing ko main UI thread se alag kar sakta hai.

    Humne PDF.js main library import kar di hai, lekin PDF.js ko
    worker file ka location bhi batana padta hai.

    GlobalWorkerOptions.workerSrc:
    PDF.js ko batata hai ki worker JavaScript file kahan available hai.

    IMPORTANT:
    Main PDF.js aur worker ka version same rakhna chahiye.

    Main library:
    pdf.js 4.4.168

    Worker:
    pdf.worker 4.4.168
*/

/*
    PDF.js PDF parsing ke liye Web Worker use karta hai.

    Simple idea:

    Main Thread:
    → UI
    → DOM
    → clicks
    → scrolling

    Worker:
    → PDF parsing / heavy PDF processing

    Isse heavy PDF processing ko main UI work se
    separate rakhne me help milti hai.


    PROBLEM WE FACED:

    Console error:

    No "GlobalWorkerOptions.workerSrc" specified.

    Reason:
    Humne PDF.js ki main library import kar di thi,
    lekin PDF.js ko ye nahi pata tha ki uski
    worker file kahan located hai.


    GlobalWorkerOptions.workerSrc:

    → PDF.js ko worker file ka source/location batata hai.

    Hum basically PDF.js ko keh rahe hain:

    "Jab tumhe worker chahiye,
     worker JavaScript file is URL par available hai."


    Main PDF.js:
    pdf.min.mjs

    Worker:
    pdf.worker.min.mjs


    IMPORTANT:
    Main PDF.js aur worker ka version compatible/same
    rakhna chahiye.

    Here both are version 4.4.168.
*/

pdfjslib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs";


// check whether PDF.js was successfully imported.

// console.log("PDF.js is loaded: ");
// console.log(pdfjslib);



/*
    Select our HTML file input.

    #pdfInput means:
    select the element having id="pdfInput".
*/

let pdfInput = document.querySelector("#pdfInput");

let zoomOutButton = document.querySelector("#zoomOutButton");
let zoomInButton = document.querySelector("#zoomInButton");
let zoomPercentage = document.querySelector("#zoomPercentage");


// Dismiss the word menu before a click elsewhere is processed.
// pointerdown lets a subsequent word click create its new menu normally.
document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest(".word-popup, .explanation-popup")) {
        document.querySelector(".word-popup")?.remove();
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        document.querySelector(".word-popup")?.remove();
    }
});

// Show explanations in an accessible popup above the PDF.
function createExplanationPopup(word) {
    document.querySelector(".explanation-popup")?.remove();

    const dialog = document.createElement("dialog");
    dialog.className = "explanation-popup";
    dialog.setAttribute("aria-labelledby", "explanationTitle");

    const title = document.createElement("h2");
    title.id = "explanationTitle";
    title.textContent = `Explanation: ${word}`;

    const content = document.createElement("div");
    content.className = "explanation-content";
    content.setAttribute("role", "status");
    content.setAttribute("aria-live", "polite");
    content.textContent = "Getting your explanation…";

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.textContent = "Close";
    closeButton.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove());

    dialog.append(title, content, closeButton);
    document.body.append(dialog);
    dialog.showModal();
    return content;
}


// BASE_SCALE:
// Hamara original PDF rendering scale 1.5 tha.
//
// Toolbar me user ko 100% dikhane ke liye
// hum 1.5 ko base rendering size maan rahe hain.
//
// Example:
//
// zoomLevel = 1
// actual scale = 1.5 * 1
//              = 1.5
//
// But toolbar:
// 100%
const BASE_SCALE = 1.5;


// User-facing relative zoom.
//
// 1    = 100%
// 1.25 = 125%
// 0.75 = 75%
let zoomLevel = 1;


// Currently loaded PDF ko remember karega.
//
// null ka matlab:
// abhi koi PDF loaded nahi hai.
//
// Is variable ko function ke bahar rakha gaya hai
// because later:
// file upload bhi is PDF ko use karega
// aur zoom buttons bhi isi PDF ko re-render karenge.
let loadedPdf = null;
// true  -> PDF rendering chal rahi hai
// false -> PDF rendering free hai
let isRendering = false;

// =========================================================
// RENDER LOCK
// =========================================================
//
// true  -> PDF currently render ho rahi hai
// false -> rendering free hai
//
// Iska purpose:
// ek time par multiple renderPdf() calls ko
// overlap hone se rokna.
isRendering = false;


// =========================================================
// RENDER COMPLETE PDF
// =========================================================
//
// Is function ka kaam:
// currently loaded PDF ko current zoomLevel par render karna.
//
// File upload aur zoom buttons dono later
// isi SAME function ko call karenge.
// =========================================================
// FIND CURRENTLY VISIBLE PDF PAGE
// =========================================================
//
// Zoom se pehle hume pata hona chahiye ki user
// currently kis PDF page ko read kar raha hai.
//
// Hum viewer ke top ke sabse paas wali page ko
// current/anchor page maanenge.
//
function getCurrentVisiblePage() {

    let pdfContainer =
        document.querySelector("#pdfContainer");

    let pages =
        document.querySelectorAll(".pageContainer");

    // PDF render nahi hui hai.
    if (pages.length === 0) {
        return null;
    }

    // Viewer ka screen position.
    let containerRect =
        pdfContainer.getBoundingClientRect();

    let closestPage = null;
    let smallestDistance = Infinity;


    pages.forEach((page) => {

        let pageRect =
            page.getBoundingClientRect();

        // Viewer ke top aur page ke top ke beech distance.
        let distance =
            Math.abs(
                pageRect.top -
                containerRect.top
            );


        if (distance < smallestDistance) {

            smallestDistance = distance;
            closestPage = page;
        }
    });


    return closestPage;
}
//
async function renderPdf() {

     // PDF hi nahi hai.
    if (!loadedPdf) {
        return;
    }

    // Agar previous rendering abhi chal rahi hai,
    // new rendering start mat karo.
    if (isRendering) {
        console.log("Render already in progress");
        return;
    }

    // Ab rendering lock kar do.
    isRendering = true;

    let pdfContainer =
        document.querySelector("#pdfContainer");

    pdfContainer.innerHTML = "";


    /*
        Har PDF page ko one-by-one render karenge.

        loadedPdf.numPages:
        currently loaded PDF ke total pages.

        Example:

        PDF has 10 pages

        pageNumber:
        1
        2
        3
        ...
        10
    */

    for (
        let pageNumber = 1;
        pageNumber <= loadedPdf.numPages;
        pageNumber++
    ) {


        /*
            STEP: Current PDF page access karo.

            IMPORTANT:

            Pehle ye code tha:

            pdf.getPage(pageNumber)

            Lekin `pdf` file-input callback ka local variable hai.

            renderPdf() us callback ke bahar hai.

            Isliye yahan hum globally available:

            loadedPdf

            use karte hain.
        */

        let page = await loadedPdf.getPage(pageNumber);


        /*
            STEP: Extract textual content from this PDF page.

            getTextContent() asks PDF.js to process the text
            information available on the page.

            It returns a Promise, therefore we use await.

            The resolved result is a TextContent object.
        */

        let textContent = await page.getTextContent();


        // ================= COMPLETE CURRENT PAGE TEXT =================

        // PDF.js ke saare text items se item.str nikal kar
        // current page ka ek continuous text bana rahe hain.
        let pageText = textContent.items
            .map((item) => item.str)
            .join(" ");


        // ================= BASIC PDF TEXT CLEANUP =================

        // PDF layout ki wajah se "Sri" kabhi separate text items me
        // extract ho raha hai:
        //
        // "S   ri Baba"  --->  "Sri Baba"
        //
        // Ye sirf Gemini ko diye jaane wale pageText ko clean karta hai.
        // PDF Text Layer aur clicked-word selection ko change nahi karta.
        pageText = pageText.replace(/\bS\s+ri\b/g, "Sri");


        // PDF extraction me multiple spaces/newlines aa sakte hain.
        // Unhe ek normal space me convert kar rahe hain.
        //
        // Example:
        // "Baba   Neeb"  --->  "Baba Neeb"
        pageText = pageText.replace(/\s+/g, " ").trim();

        console.log("Complete page text:", pageText);


        // Create a separate container for this PDF page.
        // Later this will contain both:
        // 1. Canvas Layer
        // 2. Text Layer

        let pageContainer = document.createElement("div");
        pageContainer.classList.add("pageContainer");
        // DOM page ke saath actual PDF page number save karo.
//
// Example:
// pageContainer.dataset.pageNumber = "8"
//
// HTML roughly:
// <div class="pageContainer" data-page-number="8">
//
pageContainer.dataset.pageNumber =
    pageNumber;


        // Create a container for the selectable PDF text.
        // Later PDF.js will place the page's text inside this layer.
        let textLayerDiv = document.createElement("div");
        textLayerDiv.classList.add("textLayer");



        /*
            Every PDF page gets its own viewport.

            The viewport contains the rendering geometry
            for that particular page:
            width, height, scale, rotation, etc.
        */


        /*
            NOTE:

            Humne already:

            let page = await loadedPdf.getPage(pageNumber);

            kiya hai.

            Existing code me same page ko dobara:

            let currentPage = await pdf.getPage(pageNumber);

            fetch kiya ja raha tha.

            Abhi functionality ko simple rakhne ke liye
            same page object ko currentPage naam se reuse kar rahe hain.

            Dono same PDF page ko represent karte hain.
        */

        let currentPage = page;

        console.log(
            "Loaded page :",
            pageNumber,
            currentPage
        );


        let currentViewport = currentPage.getViewport({

            // Actual PDF.js rendering scale.
            //
            // 100% → 1.5 × 1    = 1.5
            // 125% → 1.5 × 1.25 = 1.875
            // 75%  → 1.5 × 0.75 = 1.125

            scale: BASE_SCALE * zoomLevel
        });


        pageContainer.style.width =
            `${currentViewport.width}px`;

        pageContainer.style.height =
            `${currentViewport.height}px`;


        /*
            Text Layer ko bhi EXACT SAME scale dena important hai.

            Canvas aur TextLayer ka scale same nahi hua to:

            visible PDF text
                    ↓
            selectable invisible text

            misalign ho sakta hai.

            Fir user ek word par click karega,
            lekin browser kisi doosre word ko detect kar sakta hai.
        */

        textLayerDiv.style.setProperty(
            "--scale-factor",
            currentViewport.scale
        );


        console.log(
            "Viewport for page:",
            pageNumber,
            currentViewport
        );


        /*
            Create a separate canvas for the current PDF page.

            Each PDF page gets its own canvas because each page
            will be rendered independently.
        */

        let currentCanvas =
            document.createElement("canvas");

        currentCanvas.width =
            currentViewport.width;

        currentCanvas.height =
            currentViewport.height;


        console.log(
            "canvas created for page:",
            pageNumber,
            currentCanvas
        );


        /*
            Add the current page's canvas to the PDF container.

            Each iteration creates a new canvas, so append()
            places those canvases one after another inside
            #pdfContainer.
        */


        /*
            NOTE:

            pdfContainer already renderPdf() ke start me
            select ho chuka hai.

            Isliye hume yahan dobara:

            document.querySelector("#pdfContainer")

            karne ki zarurat nahi hai.
        */

        pageContainer.append(currentCanvas);
        pageContainer.append(textLayerDiv);

        pdfContainer.append(pageContainer);


        /*
            Get the 2D drawing context for THIS page's canvas.

            currentCanvas = current page's drawing surface
            currentContext = drawing interface for that surface
        */

        let currentContext =
            currentCanvas.getContext("2d");


        console.log(
            "2d context created for page:",
            pageNumber,
            currentContext
        );


        /*
            Render the current PDF page onto
            the current page's canvas.

            currentContext:
            → WHERE/HOW this page should be drawn

            currentViewport:
            → size, scale and transformation of this page
        */

        let currentRenderTask =
            currentPage.render({

                canvasContext: currentContext,
                viewport: currentViewport
            });


        await currentRenderTask.promise;



        // ==========================================
        // TEXT LAYER
        // ==========================================

        // 1. Text Layer Initialization:
        //    PDF.js ka TextLayer instance create kar rahe hain.
        //
        //    - textContentSource:
        //      Kaunsa text render karna hai
        //      (page.getTextContent() ka data).
        //
        //    - container:
        //      DOM ka kis div me text span elements add honge
        //      (textLayerDiv).
        //
        //    - viewport:
        //      Kis scale aur orientation ke hisaab se
        //      coordinates align honge (currentViewport).
        //
        //
        // 2. Text Layer Rendering:
        //
        //    await textLayer.render()
        //
        // transparent span tags ko exactly canvas ke visual
        // text ke upar overlay karta hai taaki text mouse se
        // selectable aur copyable ban sake.

        let textLayer =
            new pdfjslib.TextLayer({

                textContentSource: textContent,
                container: textLayerDiv,
                viewport: currentViewport
            });


        await textLayer.render();



        // =========================================================
        // TEXT LAYER CLICK EVENT
        // =========================================================

        // Text Layer par click event listen kar rahe hain.
        //
        // Listener parent textLayerDiv par hai,
        // lekin event.target se actual clicked child element
        // (<span>) mil sakta hai.

        textLayerDiv.addEventListener(
            "click",
            (event) => {


                // Agar user actual text/span ke bajay Text Layer ke
                // khaali area par click karta hai,
                // event.target khud textLayerDiv hoga.
                //
                // Aise click ko word-selection ke liye process nahi karna.

                if (event.target === textLayerDiv) {

                    console.log(
                        "Clicked on empty area"
                    );

                    return;
                }



                // Mouse click ke exact screen coordinates
                // (clientX, clientY) browser ko de rahe hain.
                //
                // caretPositionFromPoint() batata hai ki us
                // screen position par text ke andar caret
                // kis character position ke paas hoga.
                //
                // Hume result me mainly do cheezein milengi:
                //
                // 1. offsetNode
                //    → clicked text ka actual Text Node
                //
                // 2. offset
                //    → us Text Node ke andar character position

                let position =
                    document.caretPositionFromPoint(
                        event.clientX,
                        event.clientY
                    );


                // Filhaal debugging ke liye complete
                // CaretPosition object console me dekh rahe hain.

                console.log(
                    "Caret position:",
                    position
                );


                // Kabhi browser valid text position na de
                // to position null ho sakta hai,
                // isliye use karne se pehle check kar rahe hain.

                if (position) {


                    // Ye generally <span> nahi,
                    // balki span ke andar actual #text node hoga.
                    //
                    // Example:
                    //
                    // <span>
                    //   #text "You are the home and embodiment of divine powers."
                    // </span>

                    console.log(
                        "Text node:",
                        position.offsetNode
                    );


                    // offset batata hai ki Text Node ke andar
                    // click roughly kis character position par hua.
                    //
                    // Example:
                    //
                    // "You are the home and embodiment..."
                    //               ^
                    //             offset

                    console.log(
                        "Character offset:",
                        position.offset
                    );


                    // Text Node ke andar jo actual string hai,
                    // use nikal rahe hain.
                    //
                    // Example:
                    //
                    // "You are the home and embodiment of divine powers."

                    let text =
                        position.offsetNode.textContent;


                    // Browser ne click ke nearest caret
                    // position ka offset diya hai.

                    let offset = position.offset;


                    // Abhi left aur right dono ko same
                    // caret position se start karte hain.

                    let start = offset;
                    let end = offset;


                    // LEFT side me tab tak jao
                    // jab tak whitespace na mil jaye.
                    //
                    // start - 1 isliye check kar rahe hain
                    // kyunki `start` caret boundary hai;
                    // uske left wala actual character dekhna hai.

                    while (
                        start > 0 &&
                        !/\s/.test(text[start - 1])
                    ) {

                        start--;
                    }


                    // RIGHT side me tab tak jao
                    // jab tak whitespace na mil jaye.
                    //
                    // text.length check ensure karta hai
                    // ki hum string ke bahar access na karein.

                    while (
                        end < text.length &&
                        !/\s/.test(text[end])
                    ) {

                        end++;
                    }


                    let isPunctuation = (char) =>
                        /[.,!?;:()[\]{}"'“”‘’]/.test(char);


                    // Starting punctuation remove

                    while (
                        start < end &&
                        isPunctuation(text[start])
                    ) {

                        start++;
                    }


                    // Ending punctuation remove

                    while (
                        end > start &&
                        isPunctuation(text[end - 1])
                    ) {

                        end--;
                    }


                    // start se end tak ka portion
                    // exact clicked word/chunk hoga.

                    let clickedWord =
                        text.slice(start, end);



                    // ============================================================
                    // FLOATING WORD POPUP
                    // ============================================================

                    // Agar previous word ka popup already open hai,
                    // pehle usko remove kar do.
                    //
                    // Isse har click par multiple popups
                    // accumulate nahi honge.

                    let oldPopup =
                        document.querySelector(".word-popup");


                    if (oldPopup) {
                        oldPopup.remove();
                    }


                    // Popup ke liye ek new div create kar rahe hain.

                    let wordPopup =
                        document.createElement("div");

                    wordPopup.classList.add(
                        "word-popup"
                    );


                    // Abhi testing ke liye sirf clicked word show karenge.
                    //
                    // textContent use kar rahe hain
                    // because clickedWord PDF se aa raha hai.
                    //
                    // Clicked word ko heading ki tarah show karne ke liye
                    // separate element bana rahe hain.

                    let wordTitle =
                        document.createElement("strong");

                    wordTitle.textContent =
                        clickedWord;



                    // Google search button.

                    let googleButton =
                        document.createElement("button");

                    googleButton.textContent =
                        "Search Google";


                    // ============================================================
                    // GOOGLE SEARCH BUTTON
                    // ============================================================

                    // User jab "Search Google" button click karega,
                    // tab clicked PDF word ke liye
                    // Google query automatically banegi.

                    googleButton.addEventListener(
                        "click",
                        () => {


                            // User ko manually query type nahi karni padegi.
                            //
                            // Example:
                            //
                            // NAINITAL
                            // ↓
                            // "NAINITAL meaning in English Hindi
                            // synonyms antonyms"

                            let googleQuery =
                                `${clickedWord} all meanings in English Hindi synonyms antonyms and usage example`;


                            // encodeURIComponent()
                            // query ko URL-safe format me convert karta hai.

                            let googleSearchUrl =
                                "https://www.google.com/search?q=" +
                                encodeURIComponent(
                                    googleQuery
                                );


                            // Google ko ek small separate
                            // browser window me open karo.
                            //
                            // Google popup ko compact rakhenge.
                            //
                            // Hamare white word-popup ki
                            // current position/size nikalo.

                            let wordPopupRect =
                                wordPopup.getBoundingClientRect();


                            let popupWidth = 400;
                            let popupHeight = 400;


                            // getBoundingClientRect()
                            // viewport coordinates deta hai.
                            //
                            // window.screenX / screenY add karke
                            // screen coordinates banate hain.
                            //
                            // wordPopupRect.right =
                            // white popup ka RIGHT edge
                            //
                            // + 10 =
                            // dono windows ke beech small gap

                            let popupLeft =
                                window.screenX +
                                wordPopupRect.right +
                                10;


                            // Google window ko white popup ke
                            // same vertical level par rakho.

                            let popupTop =
                                window.screenY +
                                wordPopupRect.top;


                            console.log(
                                "Word popup rect:",
                                wordPopupRect
                            );

                            console.log(
                                "Google popup left:",
                                popupLeft
                            );

                            console.log(
                                "Google popup top:",
                                popupTop
                            );


                            window.open(
                                googleSearchUrl,
                                "googleSearch",
                                `width=${popupWidth},height=${popupHeight},left=${popupLeft},top=${popupTop}`
                            );


                            // Google search open hone ke baad
                            // small action popup remove kar do.

                            wordPopup.remove();
                        }
                    );



                    // Gemini contextual explanation button.

                    let geminiButton =
                        document.createElement("button");

                    geminiButton.textContent =
                        "Explain ✨";


                    // Elements ko popup ke andar add karo.

                    wordPopup.append(wordTitle);
                    wordPopup.append(
                        document.createElement("br")
                    );

                    wordPopup.append(googleButton);
                    wordPopup.append(geminiButton);


                    // Popup ko webpage ke DOM me add karo.

                    document.body.append(wordPopup);


                    // Mouse click ki screen position ke
                    // relative popup place karo.
                    //
                    // +15 → clicked word se thoda RIGHT
                    // -80 → clicked word se thoda UP

                    const popupBounds = wordPopup.getBoundingClientRect();
                    wordPopup.style.left = `${Math.max(8, Math.min(
                        event.clientX + 15, window.innerWidth - popupBounds.width - 8
                    ))}px`;
                    wordPopup.style.top = `${Math.max(8, Math.min(
                        event.clientY - 80, window.innerHeight - popupBounds.height - 8
                    ))}px`;



                    // ================= GEMINI CONTEXT DATA =================

                    // Exact text chunk/span
                    // on which the user clicked.

                    let clickedTextChunk = text;


                    // These are the three pieces of information
                    // that we will later send to our
                    // Flask backend / Gemini API.

                    console.log(
                        "===== GEMINI INPUT TEST ====="
                    );

                    console.log(
                        "Clicked word:",
                        clickedWord
                    );

                    console.log(
                        "Clicked text chunk:",
                        clickedTextChunk
                    );

                    console.log(
                        "Current page text:",
                        pageText
                    );


                    // Send the clicked word and its
                    // PDF context to our Flask backend.


                    console.log(
                        "Start:",
                        start
                    );

                    console.log(
                        "End:",
                        end
                    );

                    console.log(
                        "Clicked word:",
                        clickedWord
                    );



                    // ================= FIND SENTENCE OF CLICKED WORD =================

                    // Current page ke complete text me
                    // clicked word ko find karo.

                    let wordIndex =
                        pageText.indexOf(clickedWord);


                    console.log(
                        "Word index in page:",
                        wordIndex
                    );



                    // ---------------- CONTEXT WINDOW OPTIMIZATION ----------------

                    // We do not need to send the
                    // entire PDF page to Gemini.
                    //
                    // For now, take up to
                    // 500 characters before and after the word.

                    let contextSize = 500;


                    // Prevent the starting position
                    // from going below 0.

                    let contextStart =
                        Math.max(
                            0,
                            wordIndex - contextSize
                        );


                    // Prevent the ending position
                    // from going beyond the page text.

                    let contextEnd =
                        Math.min(

                            pageText.length,

                            wordIndex +
                            clickedWord.length +
                            contextSize
                        );


                    // Extract a smaller part of the page
                    // around the target word.

                    let contextWindow =
                        pageText.slice(
                            contextStart,
                            contextEnd
                        );


                    console.log(
                        "Full page length:",
                        pageText.length
                    );

                    console.log(
                        "Context window length:",
                        contextWindow.length
                    );

                    console.log(
                        "Context window:",
                        contextWindow
                    );



                    // ============================================================
                    // OLD BEHAVIOR: AUTOMATIC GEMINI REQUEST
                    //
                    // Earlier every PDF word click automatically called Gemini.
                    // This caused unnecessary API requests and quickly consumed
                    // the free-tier quota.
                    //
                    // We now call Gemini only when the user explicitly presses
                    // the "Explain ✨" button.
                    // ============================================================

                    /*
                    fetch("http://127.0.0.1:5000/explain", {

                        method: "POST",

                        // Tell Flask that the request body contains JSON data.
                        headers: {
                            "Content-Type": "application/json"
                        },

                        // Convert the JavaScript object into a JSON string
                        // because HTTP sends the request body as data,
                        // not as a JS object.
                        body: JSON.stringify({

                            clickedWord: clickedWord,
                            clickedTextChunk: clickedTextChunk,
                            pageText: contextWindow
                        })
                    })

                    .then((response) => response.text())

                    .then((data) => {

                        console.log(
                            "Flask response:",
                            data
                        );
                    });
                    */



                    // ============================================================
                    // GEMINI EXPLAIN BUTTON
                    // ============================================================

                    geminiButton.addEventListener(
                        "click",
                        () => {


                            const explanationContent = createExplanationPopup(clickedWord);
                            wordPopup.remove();
                            geminiButton.disabled = true;


                            fetch(
                                "http://127.0.0.1:5000/explain",
                                {

                                    method: "POST",

                                    headers: {
                                        "Content-Type":
                                            "application/json"
                                    },

                                    body: JSON.stringify({

                                        clickedWord:
                                            clickedWord,

                                        clickedTextChunk:
                                            clickedTextChunk,

                                        pageText:
                                            contextWindow
                                    })
                                }
                            )

                            .then(
                                (response) => {
                                    if (!response.ok) {
                                        throw new Error(`Explanation request failed (${response.status}). Please try again.`);
                                    }
                                    return response.text();
                                }
                            )

                            .then(
                                (data) => {

                                    explanationContent.textContent = data.trim() ||
                                        "No explanation was returned. Please try again.";
                                }
                            )

                            .catch(
                                (error) => {

                                    explanationContent.textContent = error instanceof TypeError
                                        ? "Could not connect to the explanation service. Make sure the backend is running, then try again."
                                        : error.message;
                                }
                            )
                            .finally(() => {
                                geminiButton.disabled = false;
                            });
                        }
                    );



                    // =========================================================
                    // FIND COMPLETE SENTENCE
                    // =========================================================

                    if (wordIndex !== -1) {


                        // LEFT boundary clicked word se start hogi.

                        let sentenceStart =
                            wordIndex;


                        // Left me tab tak jao
                        // jab tak . ! ? na mil jaye.

                        while (

                            sentenceStart > 0 &&

                            !/[.!?]/.test(
                                pageText[
                                    sentenceStart - 1
                                ]
                            )
                        ) {

                            sentenceStart--;
                        }


                        // RIGHT boundary clicked word
                        // ke end se start hogi.

                        let sentenceEnd =
                            wordIndex +
                            clickedWord.length;


                        // Right me tab tak jao
                        // jab tak . ! ? na mil jaye.

                        while (

                            sentenceEnd <
                            pageText.length &&

                            !/[.!?]/.test(
                                pageText[
                                    sentenceEnd
                                ]
                            )
                        ) {

                            sentenceEnd++;
                        }


                        // . ! ? ko bhi sentence me include karo.

                        if (
                            sentenceEnd <
                            pageText.length
                        ) {

                            sentenceEnd++;
                        }


                        // Final sentence nikalo.

                        let sentence =
                            pageText
                                .slice(
                                    sentenceStart,
                                    sentenceEnd
                                )
                                .trim();


                        console.log(
                            "Sentence:",
                            sentence
                        );
                    }



                    // =========================================================
                    // EXACT WORD VISUAL SELECTION
                    // =========================================================

                    // Ek DOM Range object bana rahe hain.
                    //
                    // Range browser ko batata hai
                    // ki text ka kaunsa portion
                    // start se end tak select karna hai.

                    let range =
                        document.createRange();


                    // Selection clicked Text Node ke
                    // `start` character position se begin hogi.

                    range.setStart(
                        position.offsetNode,
                        start
                    );


                    // Selection same Text Node ke
                    // `end` character position par finish hogi.

                    range.setEnd(
                        position.offsetNode,
                        end
                    );


                    // Browser ka current Selection object
                    // le rahe hain.
                    //
                    // Ye wahi mechanism hai jo normally
                    // mouse se text select karne par
                    // blue highlight dikhata hai.

                    let selection =
                        window.getSelection();


                    // Agar pehle se koi text selected hai,
                    // us old selection ko remove kar dete hain.

                    selection.removeAllRanges();


                    // Hamara newly created word Range
                    // browser Selection me add kar dete hain.

                    selection.addRange(range);
                }
            }
        );


        console.log(
            "Page rendered successfully:",
            pageNumber
        );

    } // for loop ends



isRendering=false;} // renderPdf() ends



// ZOOM IN BUTTON
//=========================================================

zoomInButton.addEventListener("click", async () => {

    // PDF loaded nahi hai to zoom possible nahi hai.
    if (!loadedPdf) {
        return;
    }

    // Agar previous rendering abhi complete nahi hui hai,
    // to new zoom request ko ignore karo.
    //
    // Isse multiple renderPdf() ek saath run nahi honge.
    if (isRendering) {
        console.log("Please wait, PDF is still rendering.");
        return;
    }

    // Zoom 25% increase.
    //
    // 1.00 -> 100%
    // 1.25 -> 125%
    // 1.50 -> 150%
    // 1.75 -> 175%
    zoomLevel += 0.25;

    // Toolbar percentage update.
    zoomPercentage.textContent =
        `${Math.round(zoomLevel * 100)}%`;

    // PDF ko new scale par render karo.
    await renderPdf();
});
/*
    Listen for the "change" event.

    The change event occurs when the user selects
    or changes the selected PDF file.

    async is used because later we use await
    inside this function.
*/


// Run when user selects/changes a file

pdfInput.addEventListener(
    "change",
    async (event) => {


        /*
            event = information about the event.

            event.target = element that triggered the event.

            Here:

            event.target
                  ↓
            <input type="file">


            event.target.files
                  ↓
            FileList containing selected files


            files[0]
                  ↓
            First selected file
        */

        let file =
            event.target.files[0];


        /*
            'file' is a File object.

            It is NOT simply the filename.

            File object contains information such as:

            file.name
            file.size
            file.type
            file.lastModified

            It also provides methods such as:

            file.arrayBuffer()
        */


        console.log(
            "File object:"
        );

        console.log(file);



        // Read the contents of the PDF as binary data.
        //
        // arrayBuffer() is NOT a JavaScript keyword.
        // It is a built-in method available on File/Blob objects.
        //
        // arrayBuffer() returns a Promise,
        // therefore we use await.
        //
        // Since we use await, this callback is async.

        let pdfData =
            await file.arrayBuffer();



        /*
            ArrayBuffer represents raw binary data
            stored in memory.

            Current flow:

            PDF
             ↓
            File object
             ↓
            file.arrayBuffer()
             ↓
            Promise
             ↓
            await
             ↓
            ArrayBuffer
             ↓
            pdfData
        */


        console.log(
            "PDF binary data:"
        );

        console.log(pdfData);



        /*
            STEP: Give the raw PDF data to PDF.js

            pdfData contains the PDF file
            as raw binary data (ArrayBuffer).

            pdfjsLib:
            → PDF.js module that we imported earlier.

            getDocument():
            → Built-in function provided by PDF.js.
            → It starts loading and parsing the PDF.

            { data: pdfData }:
            → This is a normal JavaScript object.

               data     : pdfData
                ↑           ↑
             property      value

            We are basically telling PDF.js:

            "Use pdfData as the data of the PDF
             that you have to load."

            IMPORTANT:

            getDocument() does NOT immediately
            return the final PDF document.

            It returns a loading task object
            because loading/parsing the PDF
            can take some time.
        */


        let loadingTask =
            pdfjslib.getDocument({

                data: pdfData
            });



        /*
            loadingTask represents
            the PDF loading/parsing process.

            Rough flow:

            pdfData
               ↓
            getDocument()
               ↓
            loadingTask
               ↓
            PDF.js is loading/parsing the PDF


            loadingTask.promise is a Promise.

            This Promise will resolve when PDF.js
            has successfully loaded and parsed the PDF.


            await means:

            "Wait for THIS Promise to give its result
             before executing the following lines
             of THIS async function."

            IMPORTANT:

            await does NOT freeze the entire browser.

            The browser can still handle other events,
            animations, button clicks, etc.


            When loadingTask.promise resolves,
            its result is the PDF document object.

            That object is stored in our
            local variable 'pdf'.
        */


        let pdf =
            await loadingTask.promise;



        // =========================================================
        // SAVE CURRENT PDF
        // =========================================================

        // PDF ko outer variable me save kar rahe hain
        // so zoom buttons later isi PDF ko re-render kar saken.

        loadedPdf = pdf;



        // =========================================================
        // SHOW PDF FILE NAME
        // =========================================================

        // Selected PDF ka actual filename
        // toolbar me show karo.

        let pdfFileName =
            document.querySelector(
                "#pdfFileName"
            );

        pdfFileName.textContent =
            file.name;



        // =========================================================
        // SHOW ZOOM CONTROLS
        // =========================================================

        // PDF successfully load ho chuka hai,
        // ab zoom controls useful hain,
        // isliye show karo.

        let zoomControls =
            document.querySelector(
                ".zoom-controls"
            );

        zoomControls.style.display =
            "flex";



        // =========================================================
        // REMOVE INITIAL PLACEHOLDER
        // =========================================================

        // PDF successfully load ho chuki hai,
        // isliye initial placeholder message hata do.

        let pdfPlaceholder =
            document.querySelector(
                "#pdfPlaceholder"
            );


        if (pdfPlaceholder) {

            pdfPlaceholder.remove();
        }



        /*
            At this point PDF.js has successfully
            parsed the PDF.

            'pdf' is NOT the original File object.

            It is a PDF.js document object
            (PDFDocumentProxy).

            Through this object we can later
            access things like:

            → number of pages
            → individual pages
            → metadata
            → other PDF operations
        */


        console.log(
            "PDF document:"
        );

        console.log(pdf);



        /*
            numPages is a property
            of the PDF document.

            Example:

            If PDF contains 8 pages:

            pdf.numPages
                 ↓
                 8


            numPages is a PROPERTY,
            therefore we do NOT write:

            pdf.numPages()

            We simply write:

            pdf.numPages
        */


        console.log(
            "Number of pages:"
        );

        console.log(
            pdf.numPages
        );



        // =========================================================
        // RENDER LOADED PDF
        // =========================================================

        /*
            IMPORTANT NEW ARCHITECTURE:

            Earlier:

            File change event
                  ↓
            PDF loading
                  ↓
            rendering loop directly here


            Now:

            File change event
                  ↓
            PDF loading
                  ↓
            loadedPdf = pdf
                  ↓
            renderPdf()


            Why?

            Because later zoom buttons can also do:

            zoomLevel change
                  ↓
            renderPdf()

            Therefore rendering logic is reusable.
        */

        await renderPdf();



        /*
            Current complete flow:

            User selects PDF
                  ↓
            change event
                  ↓
            event.target.files[0]
                  ↓
            File object
                  ↓
            file.arrayBuffer()
                  ↓
            Promise
                  ↓
                await
                  ↓
            pdfData (ArrayBuffer)
                  ↓
            pdfjslib.getDocument({ data: pdfData })
                  ↓
            loadingTask
                  ↓
            loadingTask.promise
                  ↓
                await
                  ↓
            pdf (PDFDocumentProxy)
                  ↓
            loadedPdf = pdf
                  ↓
            renderPdf()
                  ↓
            every PDF page rendered
        */



        /*
            STEP: Access the first page of the PDF.

            'pdf' poore parsed PDF document ko represent karta hai.

            Lekin PDF.js me rendering aur page-specific operations
            individual pages par kiye jaate hain.

            getPage(1):
            → PDF.js se page number 1 maangta hai.

            getPage() asynchronous hai aur Promise return karta hai,
            isliye hum await use kar rahe hain.

            Promise resolve hone ke baad hume ek page object milta hai,
            jise PDF.js me PDFPageProxy kaha jata hai.

            Flow:

            pdf (PDFDocumentProxy)
                  ↓
            pdf.getPage(1)
                  ↓
               Promise
                  ↓
                await
                  ↓
            page (PDFPageProxy)
        */


        // This is used to test if first page is being
        // rendered properly.
        //
        // After that we used the loop above.

        // let page = await pdf.getPage(1);



        /*
            Check the page object in the console.

            Abhi hum page ko screen par render nahi kar rahe.

            Sirf verify kar rahe hain
            ki page successfully access hua.
        */


        // console.log("First PDF page:");
        // console.log(page);



        /*
            STEP: Create a viewport for the PDF page.

            The viewport tells us how large the PDF page
            should appear when rendered in the browser.

            scale: 1.5 means that we want to render
            the page at 1.5 times its base display scale.

            getViewport() is synchronous,
            so await is not required.
        */


        // let viewport = page.getViewport({
        //     scale: 1.5
        // });

        // console.log("Page viewport:");
        // console.log(viewport);

        // console.log("Page width:", viewport.width);
        // console.log("Page height:", viewport.height);



        /*
            STEP: Create a canvas for the PDF page.

            Canvas is an HTML drawing surface.

            PDF.js will later draw the visual representation
            of the PDF page on this canvas.

            We create it dynamically because eventually every
            PDF page will need its own canvas.
        */


        // let canvas = document.createElement("canvas");



        /*
            STEP: Set the canvas drawing dimensions.

            The viewport contains the dimensions calculated
            by PDF.js for this page at our selected scale.

            We give the canvas the same dimensions
            so that it has enough drawing space
            for the PDF page.
        */


        // canvas.width = viewport.width;
        // canvas.height = viewport.height;

        // console.log("Canvas width:", canvas.width);
        // console.log("Canvas height:", canvas.height);



        /*
            STEP: Add the canvas to the PDF viewer container.

            createElement() only creates the canvas object.

            For it to become part of the webpage,
            we must insert it into the DOM.

            We first select our existing PDF container
            and then append the canvas inside it.

            DOM structure after append:

            #pdfContainer
                  ↓
                canvas
        */


        // let pdfContainer =
        //     document.querySelector("#pdfContainer");

        // pdfContainer.append(canvas);



        /*
            STEP: Get the 2D drawing context of the canvas.

            Canvas is the drawing surface.

            The 2D context provides the drawing interface
            that PDF.js will use to draw the PDF page
            onto that canvas.

            getContext("2d") returns the context directly,
            so await is not required.
        */


        // let context =
        //     canvas.getContext("2d");

        // console.log("Canvas 2D context");
        // console.log(context);



        /*
            STEP: Render the first PDF page on the canvas.

            canvasContext:

            PDF.js ko batata hai ki kis canvas drawing context
            par PDF draw karna hai.

            viewport:

            PDF.js ko page ka size, scale
            aur transformation information deta hai.
        */


        // let renderTask = page.render({
        //
        //     canvasContext: context,
        //     viewport: viewport
        // });



        /*
            page.render() rendering start karta hai
            and ek RenderTask return karta hai.

            renderTask.promise tab resolve hoga
            jab PDF.js page ko canvas par
            completely draw kar dega.
        */


        // await renderTask.promise;

        // console.log(
        //     "First PDF page rendered successfully."
        // );

        // Till here we just rendered first page********.


    }
); // change event listener ends here



// =========================================================
// OLD BACKEND CONNECTION TEST
// =========================================================

// TEST:
// Send a POST request from the browser
// to our Flask backend.
//
// For now we are not sending PDF/word data;
// we only test communication.


// fetch("http://127.0.0.1:5000/explain", {
//
//     method: "POST"
//
// })
//
// .then((response) => response.text())
//
// .then((data) => {
//
//     console.log(
//         "Flask response:",
//         data
//     );
// });